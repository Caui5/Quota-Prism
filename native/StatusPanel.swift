import AppKit

enum QuickQuota {
    static func percent(_ value:Any?) -> String {
        guard let number=value as? NSNumber,number.doubleValue.isFinite else{return "—"}
        let n=max(0,min(100,number.doubleValue));if n>0 && n<0.1{return "<0.1%"}
        let f=NumberFormatter();f.maximumFractionDigits=1;f.minimumFractionDigits=0;f.locale=Locale(identifier:"en_US_POSIX")
        return (f.string(from:NSNumber(value:n)) ?? "—")+"%"
    }
    static func visible(_ state:[String:Any]) -> [String] {
        let settings=state["settings"] as? [String:Any] ?? [:],stored=settings["visibleProviders"] as? [String]
        let ids=["codex","antigravity"].filter{stored?.contains($0) ?? true}
        return ids.isEmpty ? ["codex","antigravity"] : ids
    }
    static func summary(_ state:[String:Any]) -> String {
        let providers=state["providers"] as? [String:[String:Any]] ?? [:]
        return [("codex","C"),("antigravity","A")].filter{visible(state).contains($0.0)}.map{id,short in
            let p=providers[id] ?? [:],groups=p["groups"] as? [[String:Any]] ?? [],windows=groups.first?["windows"] as? [[String:Any]] ?? []
            let primary=windows.first{($0["durationMinutes"] as? Int)==300} ?? windows.first
            let value=percent(primary?["remaining"])
            return short+" "+((p["status"] as? String == "error" && value != "—") ? "~" : "")+value
        }.joined(separator:" · ")
    }
    static func reset(_ value:Any?) -> String? {
        guard let raw=value as? String else{return nil}
        let parser=ISO8601DateFormatter();parser.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        guard let date=parser.date(from:raw) ?? ISO8601DateFormatter().date(from:raw) else{return nil}
        let format=DateFormatter();format.dateFormat="MM/dd HH:mm";return format.string(from:date)
    }
}
enum PrismStyle {
    static let text=NSColor(srgbRed:0.96,green:0.96,blue:0.97,alpha:1)
    static let secondary=NSColor(srgbRed:0.77,green:0.77,blue:0.79,alpha:1)
    static let blue=NSColor(srgbRed:0.227,green:0.616,blue:1,alpha:1)
    static let purple=NSColor(srgbRed:0.694,green:0.635,blue:0.976,alpha:1)
}
final class PrismCard:NSView {
    override func draw(_ dirtyRect:NSRect){
        let path=NSBezierPath(roundedRect:bounds.insetBy(dx:0.5,dy:0.5),xRadius:22,yRadius:22)
        NSGradient(starting:NSColor(srgbRed:0.24,green:0.24,blue:0.25,alpha:0.74),ending:NSColor(srgbRed:0.17,green:0.17,blue:0.18,alpha:0.62))!.draw(in:path,angle:-45)
        NSColor.white.withAlphaComponent(0.27).setStroke();path.lineWidth=1;path.stroke()
    }
}
final class PrismMeter:NSView {
    let percent:Double
    let tint:NSColor
    init(_ percent:Double,weekly:Bool){self.percent=max(0,min(100,percent));tint=percent<=10 ? .systemOrange : weekly ? PrismStyle.purple : PrismStyle.blue;super.init(frame:.zero);heightAnchor.constraint(equalToConstant:5).isActive=true}
    required init?(coder:NSCoder){fatalError("init(coder:) unsupported")}
    override func draw(_ dirtyRect:NSRect){
        NSColor.white.withAlphaComponent(0.08).setFill();NSBezierPath(roundedRect:bounds,xRadius:2.5,yRadius:2.5).fill()
        if percent>0 {tint.setFill();NSBezierPath(roundedRect:NSRect(x:0,y:0,width:max(1,bounds.width*percent/100),height:bounds.height),xRadius:2.5,yRadius:2.5).fill()}
    }
}
final class PrismButton:NSButton {
    var primary=false
    override var intrinsicContentSize:NSSize {NSSize(width:(title as NSString).size(withAttributes:[.font:NSFont.systemFont(ofSize:12,weight:.semibold)]).width+28,height:32)}
    override func draw(_ dirtyRect:NSRect){
        let fill=primary ? NSColor.white.withAlphaComponent(isHighlighted ? 0.85 : 1) : NSColor.white.withAlphaComponent(isHighlighted ? 0.18 : 0.07)
        fill.setFill();let p=NSBezierPath(roundedRect:bounds.insetBy(dx:0.5,dy:0.5),xRadius:16,yRadius:16);p.fill()
        NSColor.white.withAlphaComponent(primary ? 0.8 : 0.22).setStroke();p.lineWidth=1;p.stroke()
        let textColor=primary ? NSColor(srgbRed:0.09,green:0.09,blue:0.10,alpha:1) : PrismStyle.text
        let attributes:[NSAttributedString.Key:Any]=[.font:NSFont.systemFont(ofSize:12,weight:.semibold),.foregroundColor:textColor.withAlphaComponent(isEnabled ? 1 : 0.5)]
        let size=(title as NSString).size(withAttributes:attributes)
        (title as NSString).draw(at:NSPoint(x:(bounds.width-size.width)/2,y:(bounds.height-size.height)/2),withAttributes:attributes)
    }
}
final class QuotaStatusPanel:NSViewController {
    let state:[String:Any]
    weak var owner:QuotaApp?
    init(state:[String:Any],owner:QuotaApp){self.state=state;self.owner=owner;super.init(nibName:nil,bundle:nil)}
    required init?(coder:NSCoder){fatalError("init(coder:) unsupported")}
    func label(_ text:String,_ size:CGFloat=12,_ color:NSColor=PrismStyle.text,_ bold:Bool=false)->NSTextField{
        let l=NSTextField(wrappingLabelWithString:text);l.font=bold ? .systemFont(ofSize:size,weight:.semibold) : .systemFont(ofSize:size);l.textColor=color;l.maximumNumberOfLines=3;return l
    }
    func row(_ left:NSView,_ right:NSView)->NSStackView{
        let spacer=NSView();spacer.setContentHuggingPriority(.defaultLow,for:.horizontal)
        let s=NSStackView(views:[left,spacer,right]);s.orientation = .horizontal;s.alignment = .centerY;return s
    }
    override func loadView(){
        let root=NSVisualEffectView();root.material = .popover;root.blendingMode = .withinWindow;root.state = .active
        root.appearance=NSAppearance(named:.darkAqua);view=root
        let stack=NSStackView();stack.orientation = .vertical;stack.alignment = .leading;stack.spacing=12
        stack.translatesAutoresizingMaskIntoConstraints=false;root.addSubview(stack)
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo:root.leadingAnchor,constant:16),stack.trailingAnchor.constraint(equalTo:root.trailingAnchor,constant:-16),stack.topAnchor.constraint(equalTo:root.topAnchor,constant:16),stack.bottomAnchor.constraint(equalTo:root.bottomAnchor,constant:-16),root.widthAnchor.constraint(equalToConstant:370)])
        func add(_ item:NSView){stack.addArrangedSubview(item);item.widthAnchor.constraint(equalTo:stack.widthAnchor).isActive=true}
        let icon=NSImageView();icon.image=NSImage(contentsOf:owner!.resources.appendingPathComponent("icon.icns"));icon.widthAnchor.constraint(equalToConstant:30).isActive=true;icon.heightAnchor.constraint(equalToConstant:30).isActive=true
        let brand=NSStackView(views:[icon,label("Quota Prism",16,PrismStyle.text,true)]);brand.spacing=7
        add(row(brand,label("额度速览",11,PrismStyle.secondary)))
        let legend=QuickQuota.visible(state).map{$0=="codex" ? "C · Codex" : "A · Antigravity"}.joined(separator:"　")
        add(label(legend+"　｜　5 小时剩余额度",11,PrismStyle.secondary))
        let providers=state["providers"] as? [String:[String:Any]] ?? [:]
        let content=NSStackView();content.orientation = .vertical;content.alignment = .leading;content.spacing=12;content.translatesAutoresizingMaskIntoConstraints=false
        var estimated:CGFloat=0
        for (id,name) in [("codex","Codex"),("antigravity","Antigravity")].filter({QuickQuota.visible(state).contains($0.0)}){
            let provider=providers[id] ?? [:],connected=provider["status"] as? String == "connected",groups=provider["groups"] as? [[String:Any]] ?? []
            let card=PrismCard();let body=NSStackView();body.orientation = .vertical;body.alignment = .leading;body.spacing=12;body.translatesAutoresizingMaskIntoConstraints=false;card.addSubview(body)
            NSLayoutConstraint.activate([body.leadingAnchor.constraint(equalTo:card.leadingAnchor,constant:14),body.trailingAnchor.constraint(equalTo:card.trailingAnchor,constant:-14),body.topAnchor.constraint(equalTo:card.topAnchor,constant:14),body.bottomAnchor.constraint(equalTo:card.bottomAnchor,constant:-14)])
            func addCard(_ item:NSView){body.addArrangedSubview(item);item.widthAnchor.constraint(equalTo:body.widthAnchor).isActive=true}
            let status=connected ? "● 已连接" : provider["status"] as? String == "error" ? (groups.isEmpty ? "暂无数据" : "上次记录") : "连接中"
            addCard(row(label(name,14,PrismStyle.text,true),label(status,11,connected ? NSColor(srgbRed:0.47,green:0.87,blue:0.71,alpha:1) : .systemOrange)));estimated+=58
            if groups.isEmpty {addCard(label("等待读取有效额度，点击刷新可重试。",12,PrismStyle.secondary));estimated+=40}
            for group in groups {
                let block=NSStackView();block.orientation = .vertical;block.alignment = .leading;block.spacing=6
                block.addArrangedSubview(label(group["name"] as? String ?? name,11,PrismStyle.secondary,true));estimated+=25
                for window in (group["windows"] as? [[String:Any]] ?? []).sorted(by:{($0["durationMinutes"] as? Int ?? Int.max)<($1["durationMinutes"] as? Int ?? Int.max)}) {
                    let remaining=window["remaining"] as? NSNumber
                    let value=label(QuickQuota.percent(remaining),13,(remaining?.doubleValue ?? 100)<=10 ? .systemOrange : PrismStyle.text,true);value.font = .monospacedDigitSystemFont(ofSize:13,weight:.semibold)
                    let line=row(label(window["name"] as? String ?? "额度",12),value);block.addArrangedSubview(line);line.widthAnchor.constraint(equalTo:block.widthAnchor).isActive=true
                    if let n=remaining,n.doubleValue.isFinite {let bar=PrismMeter(n.doubleValue,weekly:(window["durationMinutes"] as? Int ?? 0)>=10000);block.addArrangedSubview(bar);bar.widthAnchor.constraint(equalTo:block.widthAnchor).isActive=true;estimated+=11}
                    if let reset=QuickQuota.reset(window["resetsAt"]){block.addArrangedSubview(label("\(reset) 重置",10,PrismStyle.secondary));estimated+=20}
                    estimated+=26
                }
                addCard(block);estimated+=14
            }
            if !connected,let error=provider["error"] as? String {addCard(label(String(error.prefix(160)),11,PrismStyle.secondary));estimated+=50}
            content.addArrangedSubview(card);card.widthAnchor.constraint(equalTo:content.widthAnchor).isActive=true;estimated+=14
        }
        let scroll=NSScrollView();scroll.hasVerticalScroller=true;scroll.drawsBackground=false;scroll.documentView=content
        add(scroll);scroll.heightAnchor.constraint(equalToConstant:min(480,max(120,estimated))).isActive=true
        NSLayoutConstraint.activate([content.leadingAnchor.constraint(equalTo:scroll.contentView.leadingAnchor),content.trailingAnchor.constraint(equalTo:scroll.contentView.trailingAnchor),content.topAnchor.constraint(equalTo:scroll.contentView.topAnchor),content.widthAnchor.constraint(equalTo:scroll.contentView.widthAnchor)])
        let enabled=(state["jobs"] as? [[String:Any]] ?? []).filter{$0["enabled"] as? Bool == true}.count
        add(label("\(enabled) 个自动继续任务监控中",11,PrismStyle.secondary))
        let refresh=PrismButton(title:state["polling"] as? Bool == true ? "正在刷新…" : "刷新额度",target:owner,action:#selector(QuotaApp.refreshNow));refresh.isBordered=false;refresh.isEnabled=state["polling"] as? Bool != true
        let open=PrismButton(title:"打开主窗口",target:owner,action:#selector(QuotaApp.showWindow));open.isBordered=false;open.primary=true
        add(row(refresh,open))
        preferredContentSize=NSSize(width:370,height:min(480,max(120,estimated))+165)
    }
}
