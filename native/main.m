#import <Cocoa/Cocoa.h>

@interface YouxuDelegate : NSObject <NSApplicationDelegate>
@end
@implementation YouxuDelegate
- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    NSString *script = [[[NSBundle mainBundle] resourcePath] stringByAppendingPathComponent:@"program/launcher.py"];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSTask *task = [[NSTask alloc] init];
        task.executableURL = [NSURL fileURLWithPath:@"/usr/bin/python3"];
        task.arguments = @[script];
        task.currentDirectoryURL = [NSURL fileURLWithPath:[script stringByDeletingLastPathComponent]];
        NSMutableDictionary *environment = [NSMutableDictionary dictionaryWithDictionary:[[NSProcessInfo processInfo] environment]];
        environment[@"PYTHONNOUSERSITE"] = @"1";
        environment[@"PYTHONUNBUFFERED"] = @"1";
        task.environment = environment;
        NSPipe *output = [NSPipe pipe];
        task.standardOutput = output;
        task.standardError = output;
        NSError *error = nil;
        BOOL started = [task launchAndReturnError:&error];
        NSString *message = nil;
        int status = 1;
        if (started) {
            NSData *data = [[output fileHandleForReading] readDataToEndOfFile];
            [task waitUntilExit];
            status = task.terminationStatus;
            message = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        } else {
            message = error.localizedDescription;
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            if (status != 0) {
                [NSApp activateIgnoringOtherApps:YES];
                NSAlert *alert = [[NSAlert alloc] init];
                alert.messageText = @"有序暂时无法启动";
                alert.informativeText = message.length ? message : @"请确认已安装 Chrome，然后重新打开有序。";
                [alert addButtonWithTitle:@"知道了"];
                [alert runModal];
            }
            [NSApp terminate:nil];
        });
    });
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc > 1 && strcmp(argv[1], "--check") == 0) {
            NSFileManager *fm = [NSFileManager defaultManager];
            NSString *resources = [[NSBundle mainBundle] resourcePath];
            NSArray *required = @[@"program/launcher.py", @"program/server.py", @"program/web/index.html", @"program/web/app.js", @"program/web/model.js", @"program/web/sync.js", @"program/web/style.css", @"AppIcon.icns"];
            NSMutableArray *missing = [NSMutableArray array];
            for (NSString *file in required) if (![fm fileExistsAtPath:[resources stringByAppendingPathComponent:file]]) [missing addObject:file];
            BOOL python = [fm isExecutableFileAtPath:@"/usr/bin/python3"];
            BOOL chrome = [fm fileExistsAtPath:@"/Applications/Google Chrome.app"] || [fm fileExistsAtPath:[NSHomeDirectory() stringByAppendingPathComponent:@"Applications/Google Chrome.app"]];
            NSDictionary *result = @{@"resources": resources ?: @"", @"missing": missing, @"pythonAvailable": @(python), @"chromeAvailable": @(chrome), @"browser": @"Google Chrome", @"dataDirectory": [NSHomeDirectory() stringByAppendingPathComponent:@"Documents/有序时间管理数据"]};
            NSData *json = [NSJSONSerialization dataWithJSONObject:result options:NSJSONWritingPrettyPrinted error:nil];
            fwrite(json.bytes, 1, json.length, stdout);fputc('\n', stdout);
            return missing.count || !python || !chrome ? 1 : 0;
        }
        NSApplication *application = [NSApplication sharedApplication];
        [application setActivationPolicy:NSApplicationActivationPolicyAccessory];
        __attribute__((objc_precise_lifetime)) YouxuDelegate *delegate = [[YouxuDelegate alloc] init];
        application.delegate = delegate;
        [application run];
    }
    return 0;
}
