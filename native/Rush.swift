import Foundation
import AVFoundation

// Rush assembles compatible MP4 sample ranges without decoding video.
// AVFoundation retains decode dependencies and represents partial GOPs with edit lists.
struct Segment: Decodable { let file:String; let start:Double; let length:Double; let audio:Bool }
struct Plan: Decodable { let output:String; let segments:[Segment] }
struct Issue: LocalizedError { let message:String; var errorDescription:String? { message } }
func time(_ seconds: Double) -> CMTime { CMTime(seconds: seconds, preferredTimescale: 60000) }

@main struct Rush {
 static func main() async {
  do {
   let plan = try JSONDecoder().decode(Plan.self, from: FileHandle.standardInput.readDataToEndOfFile())
   let mix = AVMutableComposition()
   guard let track = mix.addMutableTrack(withMediaType: .video, preferredTrackID:kCMPersistentTrackID_Invalid) else {throw Issue(message:"No video track")}
   let sound = mix.addMutableTrack(withMediaType:.audio, preferredTrackID:kCMPersistentTrackID_Invalid)
   var cursor = CMTime.zero
   var reference: CMFormatDescription?
   var sources = [String:AVURLAsset]()
   for s in plan.segments {
    let source = sources[s.file] ?? AVURLAsset(url: URL(fileURLWithPath:s.file),options:[AVURLAssetPreferPreciseDurationAndTimingKey:true])
    sources[s.file] = source
    guard let v = try await source.loadTracks(withMediaType:.video).first,
          let fmt = try await v.load(.formatDescriptions).first else {throw Issue(message:"No video format")}
    let transform = try await v.load(.preferredTransform)
    if let ref = reference {
     if !CMFormatDescriptionEqual(ref,otherFormatDescription:fmt) || transform != track.preferredTransform {throw Issue(message:"Mismatched stream format")}
    } else {reference=fmt;track.preferredTransform=transform}
    let range = CMTimeRange(start:time(s.start),duration:time(s.length))
    try track.insertTimeRange(range,of:v,at:cursor)
    if s.audio,let a = try await source.loadTracks(withMediaType:.audio).first {
     try sound?.insertTimeRange(range,of:a,at:cursor)
    }
    cursor = CMTimeAdd(cursor,range.duration)
   }
   if let a=sound,a.segments.isEmpty {mix.removeTrack(a)}
   guard let exporter = AVAssetExportSession(asset:mix,presetName:AVAssetExportPresetPassthrough) else {throw Issue(message:"Passthrough unavailable")}
   exporter.shouldOptimizeForNetworkUse = true
   try await exporter.export(to:URL(fileURLWithPath:plan.output),as:.mp4)
  } catch {FileHandle.standardError.write(Data((error.localizedDescription+"\n").utf8));exit(1)}
 }
}
