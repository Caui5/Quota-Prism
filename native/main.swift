import AppKit
let application=NSApplication.shared
let delegate=QuotaApp()
application.setActivationPolicy(.regular)
application.delegate=delegate
application.run()
