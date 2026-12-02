import AppKit
let output=CommandLine.arguments[1]
let image=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:1024,pixelsHigh:1024,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
NSGraphicsContext.saveGraphicsState();NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:image)
func color(_ hex:UInt32,_ alpha:CGFloat=1)->NSColor {NSColor(srgbRed:CGFloat((hex>>16)&255)/255,green:CGFloat((hex>>8)&255)/255,blue:CGFloat(hex&255)/255,alpha:alpha)}
func polygon(_ points:[NSPoint])->NSBezierPath{let p=NSBezierPath();p.move(to:points[0]);for v in points.dropFirst(){p.line(to:v)};p.close();p.lineJoinStyle = .round;return p}
func gradient(_ path:NSBezierPath,_ a:UInt32,_ b:UInt32,_ angle:CGFloat){NSGradient(starting:color(a),ending:color(b))!.draw(in:path,angle:angle)}
let tile=NSBezierPath(roundedRect:NSRect(x:96,y:96,width:832,height:832),xRadius:185,yRadius:185)
let shadow=NSShadow();shadow.shadowColor=color(0x000000,0.28);shadow.shadowBlurRadius=20;shadow.shadowOffset=NSSize(width:0,height:-8)
NSGraphicsContext.saveGraphicsState();shadow.set();gradient(tile,0x243D62,0x101525,-85);NSGraphicsContext.restoreGraphicsState()
color(0xD1E6FF,0.28).setStroke();tile.lineWidth=2;tile.stroke()
let top=NSPoint(x:512,y:795),left=NSPoint(x:252,y:350),right=NSPoint(x:772,y:350),bottom=NSPoint(x:512,y:222),mid=NSPoint(x:512,y:445)
let leftFace=polygon([top,left,bottom]);gradient(leftFace,0xC7F3FF,0x1684ED,-75)
let rightFace=polygon([top,right,bottom]);gradient(rightFace,0xC5C0FF,0x6757D8,-115)
let base=polygon([left,mid,right,bottom]);gradient(base,0xC8E9FF,0x5696EB,-90)
let outline=polygon([top,left,bottom,right]);color(0xDEEEFF,0.75).setStroke();outline.lineWidth=5;outline.stroke()
let edges=NSBezierPath();edges.move(to:top);edges.line(to:mid);edges.line(to:left);edges.move(to:mid);edges.line(to:right);edges.move(to:mid);edges.line(to:bottom)
color(0xFFFFFF,0.65).setStroke();edges.lineWidth=4;edges.lineCapStyle = .round;edges.stroke()
// Restrained upper-left specular edge, visible even at small Dock sizes.
let shine=NSBezierPath();shine.move(to:NSPoint(x:512,y:786));shine.line(to:NSPoint(x:267,y:355));color(0xFFFFFF,0.58).setStroke();shine.lineWidth=6;shine.lineCapStyle = .round;shine.stroke()
NSGraphicsContext.restoreGraphicsState()
try image.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:output))
