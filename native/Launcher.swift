import AppKit
import Foundation

final class StudioApp: NSObject, NSApplicationDelegate {
 let item = NSStatusBar.system.statusItem(withLength:NSStatusItem.squareLength)
 let directory = Bundle.main.bundleURL.deletingLastPathComponent()
 let address = URL(string:"http://127.0.0.1:4317/")!
 var process:Process?
 var stopping=false
 func applicationDidFinishLaunching(_ note:Notification) {
  item.button?.image=NSImage(systemSymbolName:"film.stack",accessibilityDescription:"Framepath")
  item.button?.toolTip="Framepath Studio"
  let menu=NSMenu()
  menu.addItem(withTitle:"Open Framepath",action:#selector(show),keyEquivalent:"o").target=self
  menu.addItem(withTitle:"Open studio folder",action:#selector(folder),keyEquivalent:"").target=self
  menu.addItem(.separator())
  menu.addItem(withTitle:"Quit Framepath server",action:#selector(quit),keyEquivalent:"q").target=self
  item.menu=menu
  ping { ok in
   if ok {self.show();NSApp.terminate(nil)}
   else {self.start()}
  }
 }
 func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{show();return true}
 func ping(_ handler:@escaping(Bool)->Void){
  var req=URLRequest(url:address.appendingPathComponent("api/health"))
  req.timeoutInterval=1
  URLSession.shared.dataTask(with:req){data,resp,error in
   let valid=data.flatMap{String(data:$0,encoding:.utf8)}?.contains("framepath-studio")==true
   DispatchQueue.main.async{handler(valid)}
  }.resume()
 }
 func start(){
  let proc=Process()
  proc.executableURL=directory.appendingPathComponent("scripts/node")
  proc.currentDirectoryURL=directory
  proc.arguments=["server/index.mjs","--production"]
  let dest=directory.appendingPathComponent(".local/server.log")
  FileManager.default.createFile(atPath:dest.path,contents:nil)
  do {
   let log=try FileHandle(forWritingTo:dest);proc.standardOutput=log;proc.standardError=log
   proc.terminationHandler={ _ in DispatchQueue.main.async{
    if !self.stopping {self.fail("The server stopped. Make sure Google Drive is running and port 4317 is free. See .local/server.log for details.")}
   }}
   try proc.run()
   process=proc;retry(480)
  }catch{fail(error.localizedDescription)}
 }
 func retry(_ n:Int){
  if stopping{return}
  ping{ ok in
   if ok {self.show()}
   else if n>0 {DispatchQueue.main.asyncAfter(deadline:.now()+0.35){self.retry(n-1)}}
   else{self.fail("Framepath is taking too long to start. Check Google Drive and open Framepath again.")}
  }
 }
 func fail(_ message:String){
  stopping=true
  let alert=NSAlert();alert.messageText="Framepath Studio";alert.informativeText=message;alert.runModal();NSApp.terminate(nil)
 }
 @objc func folder(){
  if let folder=try? String(contentsOf:directory.appendingPathComponent(".local/storage"),encoding:.utf8).trimmingCharacters(in:.whitespacesAndNewlines){NSWorkspace.shared.open(URL(fileURLWithPath:folder))}
 }
 @objc func show(){
  if let chrome=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome"){
   NSWorkspace.shared.open([address],withApplicationAt:chrome,configuration:NSWorkspace.OpenConfiguration())
  }else{NSWorkspace.shared.open(address)}
 }
 @objc func quit(){stopping=true;NSApp.terminate(nil)}
 func applicationWillTerminate(_ notification:Notification){stopping=true;if let proc=process,proc.isRunning{proc.terminate()}}
}
let application=NSApplication.shared
let delegate=StudioApp()
application.setActivationPolicy(.accessory)
application.delegate=delegate
application.run()
