import AVFoundation
import Foundation
import VideoToolbox

private enum Failure: Error { case invalid, unsupported, encode, decode }
private func require(_ ok: Bool) throws { if !ok { throw Failure.invalid } }
private func check(_ code: OSStatus) throws { if code != noErr { throw Failure.encode } }

private struct Effect: Decodable {
  let at, length, fadeIn, fadeOut, opacity: Double
  func gain(_ t: Double) -> Int32 {
    let f = t - at
    if f < 0 || f >= length { return 0 }
    let v = min(1, fadeIn > 0 ? f / fadeIn : 1, fadeOut > 0 ? (length - f) / fadeOut : 1)
    return Int32((256 * opacity * v).rounded())
  }
}
private struct Tile: Decodable {
  let effect: Effect
  let file: String
  let width, height, left, top: Int
}
private struct Window: Decodable {
  let file: String
  let first, count, timeline: Int
  let base: Effect
}
private struct Plan: Decodable {
  let width, height, fps: Int
  let config: Data
  let output: String
  let windows: [Window]
  let titles: [Tile]
}
private let format = kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange

// Callbacks are serialized. Reject any format change and all reordered or missing frames.
private final class Packets: @unchecked Sendable {
  let lock = NSLock()
  let file: FileHandle
  let plan: Plan
  var sizes: [Int] = []
  var keys: [Int] = []
  var failed = false
  init(_ p: Plan) throws {
    plan = p
    try require(FileManager.default.createFile(atPath: p.output, contents: nil))
    file = try FileHandle(forWritingTo: URL(fileURLWithPath: p.output))
  }
  func append(_ sample: CMSampleBuffer) throws {
    guard let desc = sample.formatDescription,
      let atoms = CMFormatDescriptionGetExtension(
        desc, extensionKey: kCMFormatDescriptionExtension_SampleDescriptionExtensionAtoms)
        as? [String: Data],
      atoms["avcC"] == plan.config,
      let bytes = sample.dataBuffer
    else { throw Failure.unsupported }
    try require(
      abs(sample.presentationTimeStamp.seconds * Double(plan.fps) - Double(sizes.count)) < 0.001)
    let flags =
      CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false)
      as? [[CFString: Any]]
    if flags?.first?[kCMSampleAttachmentKey_NotSync] as? Bool != true { keys.append(sizes.count) }
    let len = CMBlockBufferGetDataLength(bytes)
    var data = Data(count: len)
    try check(
      data.withUnsafeMutableBytes {
        CMBlockBufferCopyDataBytes(
          bytes, atOffset: 0, dataLength: len, destination: $0.baseAddress!)
      })
    try file.write(contentsOf: data)
    sizes.append(len)
  }
}
private func paint(
  _ src: CVPixelBuffer, _ dst: CVPixelBuffer, _ p: Plan, _ gain: Int32,
  _ titles: [(Tile, Data)], _ t: Double
) throws {
  try require(
    CVPixelBufferGetPixelFormatType(src) == format && CVPixelBufferGetWidth(src) == p.width
      && CVPixelBufferGetHeight(src) == p.height && CVPixelBufferGetPixelFormatType(dst) == format)
  try check(CVPixelBufferLockBaseAddress(src, .readOnly))
  defer { CVPixelBufferUnlockBaseAddress(src, .readOnly) }
  try check(CVPixelBufferLockBaseAddress(dst, []))
  defer { CVPixelBufferUnlockBaseAddress(dst, []) }
  func plane(_ buffer: CVPixelBuffer, _ i: Int) -> UnsafeMutablePointer<UInt8> {
    CVPixelBufferGetBaseAddressOfPlane(buffer, i)!.assumingMemoryBound(to: UInt8.self)
  }
  func step(_ buffer: CVPixelBuffer, _ i: Int) -> Int {
    CVPixelBufferGetBytesPerRowOfPlane(buffer, i)
  }
  for i in 0...1 {
    rush_plane(
      plane(dst, i), step(dst, i), plane(src, i), step(src, i), Int32(p.width),
      Int32(p.height >> i), i == 0 ? 16 : 128, gain)
  }
  for (tile, data) in titles {
    let alpha = tile.effect.gain(t)
    if alpha == 0 { continue }
    data.withUnsafeBytes {
      rush_title(
        plane(dst, 0), step(dst, 0), plane(dst, 1), step(dst, 1),
        $0.bindMemory(to: UInt8.self).baseAddress!,
        Int32(tile.width), Int32(tile.height), Int32(tile.left), Int32(tile.top), alpha)
    }
  }
}

@main struct Patch {
  private static func process(_ p: Plan) async throws {
    try require(
      p.fps > 0 && p.fps <= 60 && p.width > 0 && p.width <= 4096 && p.height > 0 && p.height <= 4096
        && p.width % 2 == 0 && p.height % 2 == 0)
    let titles = try p.titles.map { tile -> (Tile, Data) in
      try require(
        [tile.left, tile.top, tile.width, tile.height].allSatisfy {
          $0 >= 0 && $0 <= 4096 && $0 % 2 == 0
        } && tile.left + tile.width <= p.width && tile.top + tile.height <= p.height)
      let data = try Data(contentsOf: URL(fileURLWithPath: tile.file), options: .mappedIfSafe)
      try require(data.count == tile.width * tile.height * 4)
      return (tile, data)
    }
    let out = try Packets(p)
    var session: VTCompressionSession?
    let spec = [kVTVideoEncoderSpecification_EnableLowLatencyRateControl: true] as CFDictionary
    let pixel: [CFString: Any] = [
      kCVPixelBufferPixelFormatTypeKey: format, kCVPixelBufferIOSurfacePropertiesKey: [:],
    ]
    try check(
      VTCompressionSessionCreate(
        allocator: nil, width: Int32(p.width), height: Int32(p.height),
        codecType: kCMVideoCodecType_H264, encoderSpecification: spec,
        imageBufferAttributes: pixel as CFDictionary,
        compressedDataAllocator: nil, outputCallback: nil, refcon: nil,
        compressionSessionOut: &session))
    guard let enc = session else { throw Failure.unsupported }
    defer { VTCompressionSessionInvalidate(enc) }
    let config: [CFString: Any] = [
      kVTCompressionPropertyKey_ProfileLevel: kVTProfileLevel_H264_High_AutoLevel,
      kVTCompressionPropertyKey_AllowFrameReordering: false,
      kVTCompressionPropertyKey_ExpectedFrameRate: p.fps,
      kVTCompressionPropertyKey_AverageBitRate: Int(Double(p.width * p.height * p.fps) * 0.42),
      kVTCompressionPropertyKey_MaxKeyFrameInterval: p.fps,
      kVTCompressionPropertyKey_RealTime: true,
      kVTCompressionPropertyKey_ColorPrimaries: kCVImageBufferColorPrimaries_ITU_R_709_2,
      kVTCompressionPropertyKey_YCbCrMatrix: kCVImageBufferYCbCrMatrix_ITU_R_709_2,
      kVTCompressionPropertyKey_TransferFunction: kCVImageBufferTransferFunction_sRGB,
    ]
    try check(VTSessionSetProperties(enc, propertyDictionary: config as CFDictionary))
    try check(VTCompressionSessionPrepareToEncodeFrames(enc))
    guard let pool = VTCompressionSessionGetPixelBufferPool(enc) else { throw Failure.unsupported }
    func stamp(_ i: Int) -> CMTime { CMTime(value: Int64(i), timescale: Int32(p.fps)) }
    var n = 0
    for win in p.windows {
      let asset = AVURLAsset(url: URL(fileURLWithPath: win.file))
      guard let track = try await asset.loadTracks(withMediaType: .video).first else {
        throw Failure.decode
      }
      let reader = try AVAssetReader(asset: asset)
      let output = AVAssetReaderTrackOutput(
        track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: format])
      output.alwaysCopiesSampleData = false
      reader.add(output)
      reader.timeRange = CMTimeRange(start: stamp(win.first), duration: stamp(win.count))
      guard reader.startReading() else { throw Failure.decode }
      defer { reader.cancelReading() }
      for i in 0..<win.count {
        try autoreleasepool {
          guard let sample = output.copyNextSampleBuffer(), let src = sample.imageBuffer,
            abs(sample.presentationTimeStamp.seconds * Double(p.fps) - Double(win.first + i))
              < 0.001
          else { throw Failure.decode }
          var buf: CVPixelBuffer?
          try check(CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buf))
          guard let dst = buf else { throw Failure.encode }
          let t = Double(win.timeline + i) / Double(p.fps)
          try paint(src, dst, p, win.base.gain(t), titles, t)
          let options = i == 0 ? [kVTEncodeFrameOptionKey_ForceKeyFrame: true] as CFDictionary : nil
          try check(
            VTCompressionSessionEncodeFrame(
              enc, imageBuffer: dst, presentationTimeStamp: stamp(n),
              duration: stamp(1), frameProperties: options, infoFlagsOut: nil
            ) { code, _, result in
              out.lock.lock()
              defer { out.lock.unlock() }
              if out.failed { return }
              do {
                guard code == 0, let result else { throw Failure.encode }
                try out.append(result)
              } catch { out.failed = true }
            })
          n += 1
        }
      }
      try check(VTCompressionSessionCompleteFrames(enc, untilPresentationTimeStamp: .invalid))
      try require(!out.failed && out.sizes.count == n && out.keys.contains(n - win.count))
    }
    try out.file.close()
    FileHandle.standardOutput.write(
      try JSONEncoder().encode(["sizes": out.sizes, "keys": out.keys]))
  }
  static func main() async {
    do {
      try await process(
        JSONDecoder().decode(Plan.self, from: FileHandle.standardInput.readDataToEndOfFile()))
    } catch {
      FileHandle.standardError.write(Data("Incompatible camera patches (\(error))\n".utf8))
      exit(1)
    }
  }
}
