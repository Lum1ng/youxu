#import <Cocoa/Cocoa.h>
int main(int argc,const char *argv[]) {
    @autoreleasepool {
        if(argc!=2)return 1;
        NSString *directory=[NSString stringWithUTF8String:argv[1]];
        [[NSFileManager defaultManager] createDirectoryAtPath:directory withIntermediateDirectories:YES attributes:nil error:nil];
        NSDictionary *sizes=@{@"icon_16x16.png":@16,@"icon_16x16@2x.png":@32,@"icon_32x32.png":@32,@"icon_32x32@2x.png":@64,@"icon_128x128.png":@128,@"icon_128x128@2x.png":@256,@"icon_256x256.png":@256,@"icon_256x256@2x.png":@512,@"icon_512x512.png":@512,@"icon_512x512@2x.png":@1024};
        for(NSString *name in sizes) {
            NSInteger size=[sizes[name] integerValue];
            NSBitmapImageRep *bitmap=[[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:size pixelsHigh:size bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
            [NSGraphicsContext saveGraphicsState];
            [NSGraphicsContext setCurrentContext:[NSGraphicsContext graphicsContextWithBitmapImageRep:bitmap]];
            NSAffineTransform *scale=[NSAffineTransform transform];[scale scaleBy:(CGFloat)size/1024.0];[scale concat];
            [[NSColor colorWithCalibratedRed:0.161 green:0.357 blue:0.278 alpha:1] setFill];
            [[NSBezierPath bezierPathWithRoundedRect:NSMakeRect(38,38,948,948) xRadius:210 yRadius:210] fill];
            NSBezierPath *circle=[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(234,234,556,556)];circle.lineWidth=43;[[NSColor whiteColor] setStroke];[circle stroke];
            NSBezierPath *hands=[NSBezierPath bezierPath];hands.lineWidth=47;hands.lineCapStyle=NSLineCapStyleRound;hands.lineJoinStyle=NSLineJoinStyleRound;[hands moveToPoint:NSMakePoint(512,696)];[hands lineToPoint:NSMakePoint(512,512)];[hands lineToPoint:NSMakePoint(668,512)];[hands stroke];
            [NSGraphicsContext restoreGraphicsState];
            NSData *png=[bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
            [png writeToFile:[directory stringByAppendingPathComponent:name] atomically:YES];
        }
    }
    return 0;
}
