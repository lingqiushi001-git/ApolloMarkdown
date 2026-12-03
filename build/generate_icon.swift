import AppKit
import CoreGraphics
import Foundation

func renderIconData(size: Int) -> Data {
    let s = CGFloat(size)
    guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: size,
        pixelsHigh: size,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ), let gctx = NSGraphicsContext(bitmapImageRep: rep) else {
        fatalError("Failed to create bitmap context for \(size)")
    }

    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = gctx
    let ctx = gctx.cgContext

    ctx.setAllowsAntialiasing(true)
    ctx.setShouldAntialias(true)
    ctx.interpolationQuality = .high

    // Clear transparent canvas
    ctx.clear(CGRect(x: 0, y: 0, width: s, height: s))

    // Apple macOS HIG squircle geometry (824x824 centered in 1024x1024)
    let scale = s / 1024.0
    let inset = 100.0 * scale
    let box = CGRect(x: inset, y: inset, width: s - inset * 2.0, height: s - inset * 2.0)
    let cornerRadius = 186.0 * scale
    let squirclePath = CGPath(roundedRect: box, cornerWidth: cornerRadius, cornerHeight: cornerRadius, transform: nil)

    // Subtle macOS drop shadow
    ctx.saveGState()
    ctx.setShadow(
        offset: CGSize(width: 0, height: -14.0 * scale),
        blur: 28.0 * scale,
        color: CGColor(red: 0.12, green: 0.10, blue: 0.08, alpha: 0.24)
    )
    ctx.addPath(squirclePath)
    ctx.setFillColor(CGColor(red: 0.96, green: 0.94, blue: 0.89, alpha: 1.0))
    ctx.fillPath()
    ctx.restoreGState()

    // Warm archival paper gradient fill clipped to squircle
    ctx.saveGState()
    ctx.addPath(squirclePath)
    ctx.clip()

    let cs = CGColorSpaceCreateDeviceRGB()
    let bgColors = [
        CGColor(red: 0.985, green: 0.972, blue: 0.935, alpha: 1.0), // #FBF8EE top
        CGColor(red: 0.945, green: 0.918, blue: 0.855, alpha: 1.0), // #F1EADA bottom
    ] as CFArray
    if let grad = CGGradient(colorsSpace: cs, colors: bgColors, locations: [0.0, 1.0]) {
        ctx.drawLinearGradient(
            grad,
            start: CGPoint(x: s * 0.3, y: box.maxY),
            end: CGPoint(x: s * 0.7, y: box.minY),
            options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
        )
    }

    // Crisp 1.5px inner paper highlight rim
    let innerBox = box.insetBy(dx: 1.5 * scale, dy: 1.5 * scale)
    let innerPath = CGPath(
        roundedRect: innerBox,
        cornerWidth: cornerRadius - 1.5 * scale,
        cornerHeight: cornerRadius - 1.5 * scale,
        transform: nil
    )
    ctx.addPath(innerPath)
    ctx.setStrokeColor(CGColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.72))
    ctx.setLineWidth(3.0 * scale)
    ctx.strokePath()

    // Subtle hairline outer border for crispness on light wallpapers
    ctx.addPath(squirclePath)
    ctx.setStrokeColor(CGColor(red: 0.25, green: 0.21, blue: 0.15, alpha: 0.10))
    ctx.setLineWidth(2.0 * scale)
    ctx.strokePath()

    // Architectural Folded-Page "M" Monogram in Deep Charcoal (#1B232C)
    // Coordinate helper: normalized (0..1024) in Y-down (design coords) -> CG Y-up
    func pt(_ x: CGFloat, _ yDown: CGFloat) -> CGPoint {
        return CGPoint(x: x * scale, y: (1024.0 - yDown) * scale)
    }

    let inkColor = CGColor(red: 0.106, green: 0.137, blue: 0.173, alpha: 1.0) // #1B232C
    let tealColor = CGColor(red: 0.137, green: 0.431, blue: 0.388, alpha: 1.0) // #236E63

    // Left vertical stem (with diagonal folded-page cut along inner top-right)
    let leftStem = CGMutablePath()
    leftStem.move(to: pt(268, 302))
    leftStem.addLine(to: pt(268, 722))
    leftStem.addLine(to: pt(366, 722))
    leftStem.addLine(to: pt(366, 488))
    leftStem.closeSubpath()

    ctx.addPath(leftStem)
    ctx.setFillColor(inkColor)
    ctx.fillPath()

    // Right vertical stem (mirrored diagonal folded-page cut)
    let rightStem = CGMutablePath()
    rightStem.move(to: pt(756, 302))
    rightStem.addLine(to: pt(756, 722))
    rightStem.addLine(to: pt(658, 722))
    rightStem.addLine(to: pt(658, 488))
    rightStem.closeSubpath()

    ctx.addPath(rightStem)
    ctx.setFillColor(inkColor)
    ctx.fillPath()

    // Central bold architectural "V" stroke (separated from stems by crisp diagonal paper cuts)
    let centerV = CGMutablePath()
    centerV.move(to: pt(288, 302))
    centerV.addLine(to: pt(400, 302))
    centerV.addLine(to: pt(512, 514))
    centerV.addLine(to: pt(624, 302))
    centerV.addLine(to: pt(736, 302))
    centerV.addLine(to: pt(512, 722))
    centerV.closeSubpath()

    ctx.addPath(centerV)
    ctx.setFillColor(inkColor)
    ctx.fillPath()

    // Pine-teal bookmark ribbon notch inlaid on the upper-right diagonal stroke of the "V"
    ctx.saveGState()
    ctx.addPath(centerV)
    ctx.clip()

    let bookmark = CGMutablePath()
    bookmark.move(to: pt(600, 290))
    bookmark.addLine(to: pt(716, 290))
    bookmark.addLine(to: pt(644, 424))
    bookmark.addLine(to: pt(618, 384))
    bookmark.addLine(to: pt(570, 404))
    bookmark.closeSubpath()

    ctx.addPath(bookmark)
    ctx.setFillColor(tealColor)
    ctx.fillPath()
    ctx.restoreGState()

    ctx.restoreGState()
    NSGraphicsContext.restoreGraphicsState()
    guard let png = rep.representation(using: .png, properties: [:]) else {
        fatalError("Failed to encode PNG for \(size)")
    }
    return png
}

let projectDir = "/Users/apollo/Documents/WorkSpace/Antigravity/ApolloMarkdown-v2"
let iconsetDir = "\(projectDir)/.apollo-ui/icon-redesign/AppIcon.iconset"
try? FileManager.default.removeItem(atPath: iconsetDir)
try FileManager.default.createDirectory(atPath: iconsetDir, withIntermediateDirectories: true)

let specs: [(String, Int)] = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
]

for (filename, px) in specs {
    let png = renderIconData(size: px)
    try png.write(to: URL(fileURLWithPath: "\(iconsetDir)/\(filename)"))
}

print("Generated iconset at \(iconsetDir)")

func writeWindowsICO(sizes: [Int], to path: String) throws {
    var images: [(size: Int, data: Data)] = []
    for sz in sizes {
        images.append((sz, renderIconData(size: sz)))
    }

    var ico = Data()
    func appendLE<T: FixedWidthInteger>(_ value: T) {
        var le = value.littleEndian
        withUnsafeBytes(of: &le) { ico.append(contentsOf: $0) }
    }

    // ICONDIR header (6 bytes)
    appendLE(UInt16(0)) // reserved
    appendLE(UInt16(1)) // type = 1 (ICO)
    appendLE(UInt16(images.count))

    // ICONDIRENTRY table (16 bytes each)
    var offset = UInt32(6 + images.count * 16)
    for img in images {
        let dim = img.size >= 256 ? UInt8(0) : UInt8(img.size)
        ico.append(dim) // width
        ico.append(dim) // height
        ico.append(UInt8(0)) // colorCount
        ico.append(UInt8(0)) // reserved
        appendLE(UInt16(1)) // planes
        appendLE(UInt16(32)) // bitCount
        appendLE(UInt32(img.data.count)) // bytesInRes
        appendLE(offset) // imageOffset
        offset += UInt32(img.data.count)
    }

    for img in images {
        ico.append(img.data)
    }

    try ico.write(to: URL(fileURLWithPath: path))
}

let icoPath = "\(projectDir)/build/icon.ico"
try writeWindowsICO(sizes: [16, 24, 32, 48, 64, 128, 256], to: icoPath)
print("Generated Windows ICO at \(icoPath)")
