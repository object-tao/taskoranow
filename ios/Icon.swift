import AppKit

let bitmap = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:1024,pixelsHigh:1024,bitsPerSample:8,samplesPerPixel:3,hasAlpha:false,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:bitmap)
NSGradient(starting:NSColor(red:0.11,green:0.29,blue:0.23,alpha:1),ending:NSColor(red:0.25,green:0.48,blue:0.38,alpha:1))!.draw(in:NSRect(x:0,y:0,width:1024,height:1024),angle:65)
for (x,y,height) in [(230,335,102),(410,335,235),(590,335,375)] {
    let path=NSBezierPath()
    path.move(to:NSPoint(x:CGFloat(x),y:CGFloat(y)))
    path.line(to:NSPoint(x:CGFloat(x)+CGFloat(height)*0.57,y:CGFloat(y+height)))
    path.lineWidth=104
    path.lineCapStyle = .round
    NSColor(red:0.95,green:0.97,blue:0.91,alpha:1).setStroke()
    path.stroke()
}
NSGraphicsContext.current = nil
try bitmap.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"TaskoraNow/Assets.xcassets/AppIcon.appiconset/AppIcon.png"))
