import SwiftUI

// Light colors follow the Figma export. Keep the native appearance in dark mode.
extension Color {
    private static func adaptive(_ light: Int, _ dark: Int) -> Color {
        Color(uiColor: UIColor { traits in
            let hex = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red:CGFloat((hex >> 16) & 255)/255,
                           green:CGFloat((hex >> 8) & 255)/255,
                           blue:CGFloat(hex & 255)/255, alpha:1)
        })
    }
    static let ink = adaptive(0x192449,0xe6ebfd)
    static let muted = adaptive(0x526078,0xbac6df)
    static let rule = adaptive(0xdfe4ee,0x36405b)
    static let canvas = adaptive(0xf6f7fb,0x101522)
    static let sheetPaper = adaptive(0xffffff,0x1b2236)
    static let brand = adaptive(0x1a2755,0xb7caff)
    static let solidBrand = adaptive(0x1a2755,0x354e92)
    static let slateBlue = adaptive(0x425987,0x9eb9f5)
    static let soft = adaptive(0xe7ecf8,0x2a3551)
    static let selected = adaptive(0xdce4f5,0x394968)
    static let signal = adaptive(0xca1828,0xff7785)
    static let accentInk = adaptive(0xa61324,0xff9da8)
    static let blush = adaptive(0xfff0f1,0x311d30)
}

struct BrandLockup: View {
    var body: some View {
        HStack(spacing:12) {
            HStack(alignment:.bottom,spacing:4) {
                ForEach([8,14,20],id:\.self) { height in
                    Capsule().fill(.white).frame(width:4,height:CGFloat(height))
                        .rotationEffect(.degrees(35))
                }
            }.frame(width:40,height:40)
                .background(Color.solidBrand,in:RoundedRectangle(cornerRadius:12))
                .accessibilityHidden(true)
            Text("序事").font(.system(.title3,design:.serif,weight:.bold)).tracking(3)
        }.foregroundStyle(Color.ink)
    }
}
struct EntryBackdrop: View {
    var body: some View {
        ZStack {
            Color.canvas
            RadialGradient(colors:[Color.selected,.clear],center:.topLeading,startRadius:24,endRadius:330)
            RadialGradient(colors:[Color.blush,.clear],center:.bottomTrailing,startRadius:20,endRadius:320)
            Canvas { context,size in
                var dots = Path()
                for x in stride(from:11.0,to:Double(size.width),by:22.0) {
                    for y in stride(from:11.0,to:Double(size.height),by:22.0) {
                        dots.addEllipse(in:CGRect(x:x,y:y,width:1.8,height:1.8))
                    }
                }
                context.fill(dots,with:.color(Color.brand.opacity(0.13)))
            }
        }.ignoresSafeArea().accessibilityHidden(true)
    }
}
extension View {
    func entryField() -> some View {
        self.padding(.horizontal,14).frame(minHeight:48)
            .background(Color.canvas,in:RoundedRectangle(cornerRadius:12))
            .overlay(RoundedRectangle(cornerRadius:12).stroke(Color.rule))
    }
    func workbookBackground() -> some View {
        self.scrollContentBackground(.hidden).background(Color.canvas)
    }
}
