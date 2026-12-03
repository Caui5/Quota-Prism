import AppKit
import WebKit
import ServiceManagement
import IOKit.pwr_mgt

final class QuotaApp: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var statusItem: NSStatusItem!
    var statusMenu=NSMenu()
    let statusPopover=NSPopover()
    var latestState:[String:Any]=[:]
    var backend: Process!
    var input: Pipe!
    var output: Pipe!
    var errors: Pipe!
    var buffer = Data()
    var ready = false
    var stopping = false
    var assertion: IOPMAssertionID = 0
    var isBlocking = false
    let resources = Bundle.main.resourceURL!
    let selfTest = CommandLine.arguments.contains("--self-test")

    func applicationDidFinishLaunching(_ notification: Notification) {
        if selfTest && ProcessInfo.processInfo.environment["QUOTA_GLASS_DATA"] == nil {
            fputs("Self-test requires isolated QUOTA_GLASS_DATA\n", stderr); exit(2)
        }
        if !selfTest, let other = NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier!).first(where: {$0.processIdentifier != ProcessInfo.processInfo.processIdentifier}) {
            other.activate(options: [.activateAllWindows]); NSApp.terminate(nil); return
        }
        NSApp.appearance = NSAppearance(named: .darkAqua)
        setupMenu()
        setupWindow()
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        let mark = NSImage(size:NSSize(width:18,height:18),flipped:false){_ in
            NSColor.black.setStroke()
            let outline=NSBezierPath();outline.move(to:NSPoint(x:9,y:16));outline.line(to:NSPoint(x:2,y:5));outline.line(to:NSPoint(x:9,y:1));outline.line(to:NSPoint(x:16,y:5));outline.close();outline.lineWidth=1.5;outline.lineJoinStyle = .round;outline.stroke()
            let facets=NSBezierPath();facets.move(to:NSPoint(x:9,y:16));facets.line(to:NSPoint(x:9,y:1));facets.move(to:NSPoint(x:2,y:5));facets.line(to:NSPoint(x:9,y:8));facets.line(to:NSPoint(x:16,y:5));facets.lineWidth=1;facets.stroke();return true
        }
        mark.isTemplate=true;statusItem.button?.image=mark;statusItem.button?.toolTip="Quota Prism · 额度棱镜"
        statusItem.button?.target=self;statusItem.button?.action=#selector(statusClicked)
        statusItem.button?.sendAction(on:[.leftMouseUp,.rightMouseUp])
        statusItem.button?.font = .monospacedDigitSystemFont(ofSize:11,weight:.medium)
        statusItem.button?.imagePosition = .imageLeading
        statusItem.button?.title=" C — · A —"
        statusPopover.behavior = .transient;statusPopover.animates = !selfTest
        rebuildMenu([])
        do { try startBackend() } catch { fatalErrorDialog("无法启动本机引擎：\(error.localizedDescription)"); return }
        web.loadFileURL(resources.appendingPathComponent("src/ui/index.html"), allowingReadAccessTo: resources.appendingPathComponent("src/ui"))
        if !CommandLine.arguments.contains("--hidden") && !launchedAtLogin() { showWindow() }
    }
    func launchedAtLogin() -> Bool {
        NSAppleEventManager.shared().currentAppleEvent?.paramDescriptor(forKeyword: AEKeyword(keyAEPropData))?.paramDescriptor(forKeyword: AEKeyword(keyAELaunchedAsLogInItem))?.booleanValue ?? false
    }
    func setupMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem(); let appMenu = NSMenu()
        appMenu.addItem(withTitle: "关于 Quota Prism", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "隐藏 Quota Prism", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "退出 Quota Prism", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu; main.addItem(appItem)
        let editItem = NSMenuItem(); editItem.title = "编辑"; let edit = NSMenu(title: "编辑")
        for (title, selector, key) in [("撤销", "undo:", "z"),("重做", "redo:", "Z"),("剪切", "cut:", "x"),("复制", "copy:", "c"),("粘贴", "paste:", "v"),("全选", "selectAll:", "a")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(selector), keyEquivalent: key)
        }
        editItem.submenu = edit; main.addItem(editItem)
        let windowItem = NSMenuItem(); windowItem.title = "窗口"; let menu = NSMenu(title: "窗口")
        menu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        let show = menu.addItem(withTitle: "显示 Quota Prism", action: #selector(showWindow), keyEquivalent: "0"); show.target = self
        windowItem.submenu = menu; main.addItem(windowItem); NSApp.mainMenu = main
    }
    func setupWindow() {
        window = NSWindow(contentRect: NSRect(x:0,y:0,width:1060,height:800), styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView], backing:.buffered, defer:false)
        window.title = "Quota Prism"; window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true
        window.isOpaque = false; window.backgroundColor = .clear; window.minSize = NSSize(width:680,height:560)
        window.isReleasedWhenClosed = false; window.delegate = self; window.center()
        let material = NSVisualEffectView(frame: window.contentView!.bounds)
        material.material = .underWindowBackground; material.blendingMode = .behindWindow; material.state = .active
        material.autoresizingMask = [.width,.height]; window.contentView = material
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name:"quota")
        let script = try! String(contentsOf:resources.appendingPathComponent("native/bridge.js"), encoding:.utf8)
        config.userContentController.addUserScript(WKUserScript(source:script, injectionTime:.atDocumentStart, forMainFrameOnly:true))
        web = WKWebView(frame:material.bounds, configuration:config)
        web.setValue(false, forKey:"drawsBackground")
        web.autoresizingMask = [.width,.height]; web.navigationDelegate = self; web.uiDelegate = self; material.addSubview(web)
    }
    @objc func showWindow() {
        statusPopover.performClose(nil)
        window?.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps:true)
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool { sender.orderOut(nil); return false }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool { showWindow(); return true }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func startBackend() throws {
        backend = Process(); input = Pipe(); output = Pipe(); errors = Pipe()
        backend.executableURL = resources.appendingPathComponent("runtime/node")
        backend.arguments = [resources.appendingPathComponent("native/backend.cjs").path]
        var env = ProcessInfo.processInfo.environment
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        env["QUOTA_GLASS_DATA"] = env["QUOTA_GLASS_DATA"] ?? home + "/Library/Application Support/Quota Glass"
        env["PATH"] = [home+"/.local/bin",home+"/.gemini/bin","/opt/homebrew/bin","/usr/local/bin",env["PATH"] ?? "/usr/bin:/bin"].joined(separator:":")
        env.removeValue(forKey:"NODE_OPTIONS"); env.removeValue(forKey:"NODE_PATH")
        backend.environment = env; backend.standardInput = input; backend.standardOutput = output; backend.standardError = errors
        output.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard !data.isEmpty else { handle.readabilityHandler = nil; return }
            DispatchQueue.main.async { self?.receive(data) }
        }
        errors.fileHandleForReading.readabilityHandler = { handle in if handle.availableData.isEmpty { handle.readabilityHandler = nil } }
        backend.terminationHandler = { [weak self] _ in DispatchQueue.main.async { guard let self, !self.stopping else {return}; self.fatalErrorDialog("本机引擎意外退出，监控已停止。请重新打开 Quota Prism。"); } }
        try backend.run()
    }
    func receive(_ data: Data) {
        buffer.append(data)
        while let end = buffer.firstIndex(of:10) {
            let line = buffer.prefix(upTo:end); buffer.removeSubrange(...end)
            guard var object = try? JSONSerialization.jsonObject(with:line) as? [String:Any] else { continue }
            if var state=object["data"] as? [String:Any], object["event"] as? String == "state" {
                state=withHostMetadata(state);object["data"]=state
            }
            if var result=object["result"] as? [String:Any],let state=result["data"] as? [String:Any],state["providers"] != nil {
                result["data"]=withHostMetadata(state);object["result"]=result
            }
            if object["event"] as? String == "state" {
                rebuildMenu(object["menu"] as? [[String:Any]] ?? [])
                if let state = object["data"] as? [String:Any] { updateAwake(state);updateStatus(state) }
            }
            if ready { sendToWeb(object) }
        }
    }
    func withHostMetadata(_ input:[String:Any]) -> [String:Any] {
        var state=input
        state["appVersion"] = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
        if var settings=state["settings"] as? [String:Any] {settings["launchAtLogin"]=SMAppService.mainApp.status == .enabled;state["settings"]=settings}
        return state
    }
    func sendToWeb(_ value: [String:Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject:value, options:[.fragmentsAllowed]), let json = String(data:data,encoding:.utf8) else { return }
        web.evaluateJavaScript("window.__quotaReceive(\(json))", completionHandler:nil)
    }
    func reply(_ id: Any, data: Any = NSNull(), error: String? = nil) {
        sendToWeb(["id":id,"result":error.map{["ok":false,"error":$0] as [String:Any]} ?? ["ok":true,"data":data]])
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url, url.isFileURL,
              url.standardizedFileURL.path.hasPrefix(resources.appendingPathComponent("src/ui").path+"/"),
              let req = message.body as? [String:Any], let id = req["id"], let method = req["method"] as? String else { return }
        let args = req["args"] as? [Any] ?? []
        switch method {
        case "window:minimize": window.miniaturize(nil); reply(id)
        case "window:close": window.orderOut(nil); reply(id)
        case "provider:open":
            guard let name = args.first as? String, ["codex","antigravity"].contains(name) else {reply(id,error:"未知应用");return}
            if name == "codex" { let ok = NSWorkspace.shared.open(URL(string:"codex://")!); reply(id,error:ok ? nil : "无法打开 Codex") }
            else if let appURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.antigravity") {
                NSWorkspace.shared.openApplication(at:appURL,configuration:NSWorkspace.OpenConfiguration()){_,error in DispatchQueue.main.async{self.reply(id,error:error?.localizedDescription)}}
            } else { reply(id,error:"没有找到 Antigravity 桌面端") }
        case "folder":
            let panel = NSOpenPanel(); panel.canChooseDirectories = true; panel.canChooseFiles = false; panel.allowsMultipleSelection = false
            panel.beginSheetModal(for:window){response in self.reply(id,data:response == .OK ? (panel.url?.path as Any? ?? NSNull()) : NSNull())}
        case "settings":
            if let settings = args.first as? [String:Any], let login = settings["launchAtLogin"] as? Bool {
                do {
                    if login && SMAppService.mainApp.status != .enabled { try SMAppService.mainApp.register() }
                    if !login && SMAppService.mainApp.status == .enabled { try SMAppService.mainApp.unregister() }
                    if login && SMAppService.mainApp.status != .enabled { reply(id,error:"请在系统设置的登录项中允许 Quota Prism 后重试"); return }
                } catch {reply(id,error:"无法更新登录启动：\(error.localizedDescription)");return}
            }
            forward(req)
        case "state","refresh","threads","job:add","job:toggle","job:remove": forward(req)
        default: reply(id,error:"未知操作")
        }
    }
    func forward(_ request: [String:Any]) {
        guard backend?.isRunning == true, let data = try? JSONSerialization.data(withJSONObject:request) else {if let id=request["id"]{reply(id,error:"本机引擎未运行")};return}
        do {try input.fileHandleForWriting.write(contentsOf:data+Data([10]))} catch {if let id=request["id"]{reply(id,error:"无法连接本机引擎")}}
    }
    func rebuildMenu(_ rows:[[String:Any]]) {
        guard statusItem != nil else {return}
        let menu = NSMenu()
        if rows.isEmpty {let item=menu.addItem(withTitle:"打开 Quota Prism",action:#selector(showWindow),keyEquivalent:"");item.target=self}
        for row in rows {
            if row["type"] as? String == "separator" {menu.addItem(.separator());continue}
            guard let title=row["label"] as? String else {continue}
            let action: Selector? = title == "打开 Quota Prism" ? #selector(showWindow) : title == "立即刷新额度" ? #selector(refreshNow) : title == "退出并停止监控" ? #selector(quit) : nil
            let item = NSMenuItem(title:title.replacingOccurrences(of:"&&",with:"&"),action:action,keyEquivalent:"");item.target=self
            item.isEnabled = action != nil && (row["enabled"] as? Bool ?? true); menu.addItem(item)
        }
        statusMenu = menu
    }
    func updateStatus(_ state:[String:Any]) {
        latestState=state;statusItem.button?.title=" "+QuickQuota.summary(state)
        statusItem.button?.toolTip="Quota Prism · 首个分组的 5 小时剩余额度\n"+QuickQuota.summary(state)+"\n单击展开 · 右键显示菜单 · ~ 表示上次记录"
        if statusPopover.isShown {statusPopover.contentViewController=QuotaStatusPanel(state:state,owner:self)}
    }
    @objc func statusClicked() {
        guard let button=statusItem.button else{return}
        if NSApp.currentEvent?.type == .rightMouseUp {
            statusPopover.performClose(nil)
            statusMenu.popUp(positioning:nil,at:NSPoint(x:0,y:button.bounds.height),in:button);return
        }
        if statusPopover.isShown {statusPopover.performClose(nil);return}
        statusPopover.contentViewController=QuotaStatusPanel(state:latestState,owner:self)
        statusPopover.show(relativeTo:button.bounds,of:button,preferredEdge:.minY)
    }
    @objc func refreshNow() {forward(["id":-1,"method":"refresh","args":[]])}
    @objc func quit() {NSApp.terminate(nil)}
    func updateAwake(_ state:[String:Any]) {
        let settings=state["settings"] as? [String:Any] ?? [:], jobs=state["jobs"] as? [[String:Any]] ?? []
        let needed=(settings["keepAwake"] as? Bool ?? false) && jobs.contains{$0["enabled"] as? Bool == true}
        if needed && !isBlocking {
            isBlocking = IOPMAssertionCreateWithName(kIOPMAssertionTypePreventUserIdleSystemSleep as CFString, IOPMAssertionLevel(kIOPMAssertionLevelOn), "Quota Prism 自动继续监控" as CFString, &assertion) == kIOReturnSuccess
        } else if !needed && isBlocking {IOPMAssertionRelease(assertion);isBlocking=false}
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url=navigationAction.request.url
        decisionHandler(url?.isFileURL == true && url!.standardizedFileURL.path.hasPrefix(resources.appendingPathComponent("src/ui").path+"/") ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {ready=true;if selfTest {runSelfTest()}}
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {fatalErrorDialog("界面加载失败：\(error.localizedDescription)")}
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message:String, initiatedByFrame frame:WKFrameInfo, completionHandler:@escaping(Bool)->Void) {
        let alert=NSAlert();alert.messageText=message;alert.addButton(withTitle:"确定");alert.addButton(withTitle:"取消")
        alert.beginSheetModal(for:window){completionHandler($0 == .alertFirstButtonReturn)}
    }
    func fatalErrorDialog(_ message:String) {
        if selfTest {
            stopping=true
            try? input?.fileHandleForWriting.close()
            if backend?.isRunning == true {backend.terminate();backend.waitUntilExit()}
            fputs(message+"\n",stderr);exit(1)
        }
        let alert=NSAlert();alert.messageText="Quota Prism";alert.informativeText=message;alert.runModal();NSApp.terminate(nil)
    }
    func applicationWillTerminate(_ notification:Notification) {
        stopping=true
        if isBlocking {IOPMAssertionRelease(assertion)}
        try? input?.fileHandleForWriting.close()
        if backend?.isRunning == true {backend.terminate();backend.waitUntilExit()}
        output?.fileHandleForReading.readabilityHandler=nil; errors?.fileHandleForReading.readabilityHandler=nil
    }
    func runSelfTest() {
        let script = """
        const wait=ms=>new Promise(r=>setTimeout(r,ms));
        let state;
        for(let i=0;i<80;i++){state=(await quota.state()).data;if(state.providers.codex?.status==='connected'&&state.providers.antigravity?.status==='connected')break;await wait(500);}
        if(state.providers.codex?.status!=='connected'||state.providers.antigravity?.status!=='connected')throw Error('Provider connection failed: '+JSON.stringify(Object.fromEntries(Object.entries(state.providers).map(([k,v])=>[k,v.status]))));
        if(document.querySelector('[data-view="usage"]'))throw Error('Usage navigation remains');
        if(Object.hasOwn(state,'usage'))throw Error('Usage data remains');
        if(/Tokens|估算费用|今日用量|CC Switch/.test(document.querySelector('#content').textContent))throw Error('Usage UI remains');
        const results=[];
        for(const view of ['overview','limits','jobs','logs','settings']){
          document.querySelector('[data-view="'+view+'"]').click();await wait(50);
          if(!document.querySelector('#content').textContent.trim())throw Error('Empty '+view);
          if(document.documentElement.scrollWidth>innerWidth)throw Error('Overflow '+view);
          results.push(view);
        }
        const saved=await quota.settings({pollSeconds:120,graceSeconds:30,keepAwake:false});if(!saved.ok)throw Error(saved.error);
        const job=await quota.addJob({provider:'codex',groupId:state.providers.codex.groups[0].id,threadId:'quota-native-self-test-only',message:'self test',title:'self test'});
        if(!job.ok)throw Error(job.error);
        if(!(await quota.toggleJob(job.data.id,false)).ok)throw Error('toggle failed');
        if(!(await quota.removeJob(job.data.id)).ok)throw Error('remove failed');
        const final=(await quota.state()).data;if(final.jobs.length||final.settings.pollSeconds!==120)throw Error('Persistence failed');
        for(const choice of ['codex','antigravity','all']){
          document.querySelector('[data-view="settings"]').click();
          const form=document.querySelector('#settings-form');form.elements.providerDisplay.value=choice;
          form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
          const ids=choice==='all'?['codex','antigravity']:[choice];let saved=false;
          for(let i=0;i<120;i++){const current=(await quota.state()).data;const actual=current.settings.visibleProviders;if(JSON.stringify(actual)===JSON.stringify(ids)&&!current.polling){saved=true;break;}await wait(100);}
          if(!saved)throw Error('Display preference did not save: '+choice);
          document.querySelector('[data-view="overview"]').click();await wait(150);
          const cards=[...document.querySelectorAll('.gauge-provider')];
          if(cards.length!==ids.length||cards.some(card=>!ids.some(id=>card.classList.contains(id))))throw Error('Overview filter failed: '+choice);
          if(!document.querySelector('#footer-status').textContent.includes(ids.length+'/'+ids.length))throw Error('Connection count includes hidden services');
          document.querySelector('[data-view="limits"]').click();
          const limits=[...document.querySelectorAll('.limits-grid .quota-card')];if(limits.length!==ids.length)throw Error('Limits filter failed');
        }
        document.querySelector('[data-view="overview"]').click();
        document.querySelector('[data-add]').click();await wait(100);
        if(!document.querySelector('#job-dialog').open)throw Error('Dialog failed');
        document.querySelector('#cancel-dialog').click();
        return {views:results,providers:'both connected',jobs:'add / pause / remove passed',settings:'saved',dialog:'passed',platform:quota.platform};
        """
        web.callAsyncJavaScript(script,arguments:[:],in:nil,in:.page){result in
            switch result {
            case .failure(let error): self.fatalErrorDialog("Native self-test: \(error)")
            case .success(let data):
                print("Native WKWebView self-test: \(data)")
                guard self.statusItem.button?.title.contains("C ")==true,self.statusItem.button?.title.contains("A ")==true else {self.fatalErrorDialog("Status summary missing");return}
                guard QuickQuota.percent(nil)=="—",QuickQuota.percent(0)=="0%",QuickQuota.percent(0.01)=="<0.1%" else {self.fatalErrorDialog("Status number format failed");return}
                self.window.orderOut(nil);self.statusClicked()
                guard self.statusPopover.isShown else {self.fatalErrorDialog("Status click did not expand");return}
                if let panel=self.statusPopover.contentViewController?.view {
                    panel.layoutSubtreeIfNeeded()
                    if let bitmap=panel.bitmapImageRepForCachingDisplay(in:panel.bounds) {
                        panel.cacheDisplay(in:panel.bounds,to:bitmap)
                        if let png=bitmap.representation(using:.png,properties:[:]),let out=ProcessInfo.processInfo.environment["QUOTA_GLASS_SCREENSHOT"] {
                            try? png.write(to:URL(fileURLWithPath:out).deletingLastPathComponent().appendingPathComponent("mac-status-panel.png"))
                        }
                    }
                }
                self.statusClicked()
                guard !self.statusPopover.isShown else {self.fatalErrorDialog("Second click did not close");return}
                let stale:[String:Any]=["providers":["codex":["status":"error","groups":[["windows":[["durationMinutes":300,"remaining":23]]]]]]]
                guard QuickQuota.summary(stale).contains("C ~23%") else {self.fatalErrorDialog("Stale status marker failed");return}
                for ids in [["codex"],["antigravity"],["codex","antigravity"]] {
                    var selected=self.latestState;selected["settings"]=["visibleProviders":ids]
                    let summary=QuickQuota.summary(selected)
                    guard summary.contains("C ")==ids.contains("codex"),summary.contains("A ")==ids.contains("antigravity") else {self.fatalErrorDialog("Native provider filter failed");return}
                }
                print("Provider display modes: Codex / Antigravity / both passed")
                self.showWindow();print("Menu bar summary / single-click expand / click close: passed")
                self.testLayouts(0)
            }
        }
    }
    func testLayouts(_ index:Int) {
        let sizes=[NSSize(width:680,height:560),NSSize(width:840,height:690),NSSize(width:1280,height:800),NSSize(width:1060,height:800)]
        guard index<sizes.count else {
            self.web.takeSnapshot(with:nil){image,error in
                if let image,let tiff=image.tiffRepresentation,let bitmap=NSBitmapImageRep(data:tiff),let png=bitmap.representation(using:.png,properties:[:]),let out=ProcessInfo.processInfo.environment["QUOTA_GLASS_SCREENSHOT"] {try? png.write(to:URL(fileURLWithPath:out))}
                NSApp.terminate(nil)
            }
            return
        }
        window.setContentSize(sizes[index])
        let script="""
        await new Promise(r=>setTimeout(r,150));
        for(const view of ['overview','limits','jobs','logs','settings']){
          document.querySelector('[data-view="'+view+'"]').click();
          await new Promise(r=>setTimeout(r,30));
          const content=document.querySelector('#content');
          if(document.documentElement.scrollWidth>innerWidth||content.scrollWidth>content.clientWidth+1)throw Error('Horizontal overflow: '+view+' at '+innerWidth+'x'+innerHeight);
        }
        document.querySelector('[data-view="overview"]').click();
        return innerWidth+'x'+innerHeight+': all views passed';
        """
        web.callAsyncJavaScript(script,arguments:[:],in:nil,in:.page){result in
            switch result {case .failure(let error):self.fatalErrorDialog("Layout test: \(error)")
            case .success(let data):print("WKWebView layout: \(data)");self.testLayouts(index+1)}
        }
    }

}
