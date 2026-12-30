// macOS 13+: WKWebView is part of macOS. No external application or SDK bundle.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static NSString *const title = @"夜光花园 · 战斗管理中心";
static NSURL *child(NSURL *dir, NSString *file) { return [dir URLByAppendingPathComponent:file]; }

@interface Garden : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler>
@property (strong) NSWindow *window;
@property (strong) WKWebView *view;
@property (strong) NSTask *service;
@property (strong) NSPipe *owner;
@property (strong) NSURL *page;
@property BOOL stopping;
@end

@implementation Garden
- (void)stop {
    if (self.stopping) return;
    self.stopping = YES;
    [self.view.configuration.userContentController removeScriptMessageHandlerForName:@"gardenExport"];
    [self.owner.fileHandleForWriting closeFile];
    if (self.service.running) [self.service terminate];
}
- (void)fail:(NSString *)message {
    if (self.stopping) return;
    [self stop];
    NSAlert *alert = [NSAlert new];
    alert.messageText = title;
#ifdef NIGHT_GARDEN_BUNDLED_NODE
    alert.informativeText = message;
#else
    alert.informativeText = [message stringByAppendingString:@"\n请检查 Node 路径或重新构建。也可以手动运行 browser-mac.command 使用浏览器版。 "];
#endif
    [alert runModal];
    [NSApp terminate:nil];
}
- (BOOL)confirmClose {
    if (self.stopping || ![self.view.title hasPrefix:@"*"]) return YES;
    NSAlert *alert = [NSAlert new];
    alert.messageText = @"当前修改尚未保存，要放弃吗？";
    [alert addButtonWithTitle:@"返回编辑"];
    [alert addButtonWithTitle:@"放弃并关闭"];
    return [alert runModal] == NSAlertSecondButtonReturn;
}
- (BOOL)windowShouldClose:(NSWindow *)sender { return [self confirmClose]; }
- (void)windowWillClose:(NSNotification *)notification { [self stop]; }
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)app { return YES; }
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)app {
    return [self confirmClose] ? NSTerminateNow : NSTerminateCancel;
}
- (void)applicationWillTerminate:(NSNotification *)notification { [self stop]; }

// Standard macOS editing shortcuts are routed through the first responder.
- (void)makeMenu {
    NSMenu *bar = [NSMenu new];
    NSMenu *app = [[NSMenu alloc] initWithTitle:title];
    NSMenuItem *appItem = [NSMenuItem new]; [bar addItem:appItem]; appItem.submenu = app;
    [app addItemWithTitle:@"关闭窗口" action:@selector(performClose:) keyEquivalent:@"w"];
    [app addItemWithTitle:@"退出管理中心" action:@selector(terminate:) keyEquivalent:@"q"];
    NSMenu *edit = [[NSMenu alloc] initWithTitle:@"编辑"];
    NSMenuItem *editItem = [NSMenuItem new]; [bar addItem:editItem]; editItem.submenu = edit;
    [edit addItemWithTitle:@"撤销" action:@selector(undo:) keyEquivalent:@"z"];
    [edit addItemWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:@"拷贝" action:@selector(copy:) keyEquivalent:@"c"];
    [edit addItemWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"];
    [edit addItemWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"];
    NSApp.mainMenu = bar;
}

- (BOOL)local:(NSURL *)url {
    return self.page && [url.scheme isEqualToString:@"http"] && [url.host isEqualToString:@"127.0.0.1"] &&
        [url.port isEqual:self.page.port] && !url.user && !url.password && !url.query && [url.path isEqualToString:@"/"];
}
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
        decisionHandler:(void (^)(WKNavigationActionPolicy))reply {
    NSURL *url = action.request.URL;
    BOOL allowed = action.targetFrame.mainFrame && [self local:url] && [url.fragment isEqual:self.page.fragment];
    reply(allowed ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if (error.code != NSURLErrorCancelled) [self fail:@"无法打开本地管理页。 "];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView { [self fail:@"系统网页组件意外退出。 "]; }

- (void)webView:(WKWebView *)webView runOpenPanelWithParameters:(WKOpenPanelParameters *)params
        initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))reply {
    if (!frame.mainFrame || ![self local:frame.request.URL]) { reply(nil); return; }
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.allowedContentTypes = @[UTTypeJSON];
    panel.allowsMultipleSelection = NO;
    panel.canChooseDirectories = NO;
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        reply(result == NSModalResponseOK ? panel.URLs : nil);
    }];
}
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if (![message.name isEqualToString:@"gardenExport"] || !message.frameInfo.mainFrame ||
        ![self local:message.frameInfo.request.URL] || ![message.body isKindOfClass:NSString.class]) return;
    NSData *bytes = [message.body dataUsingEncoding:NSUTF8StringEncoding];
    if (bytes.length > 4 * 1024 * 1024) return;
    id object = [NSJSONSerialization JSONObjectWithData:bytes options:0 error:NULL];
    if (![object isKindOfClass:NSDictionary.class]) return;
    NSSavePanel *panel = [NSSavePanel savePanel];
    panel.nameFieldStringValue = @"garden.json";
    panel.allowedContentTypes = @[UTTypeJSON];
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        if (result != NSModalResponseOK) return;
        NSError *error = nil;
        if (![bytes writeToURL:panel.URL options:NSDataWritingAtomic error:&error] && error) [NSApp presentError:error];
    }];
}

- (void)showPage:(NSString *)line {
    if (self.stopping) return;
    NSRegularExpression *pattern = [NSRegularExpression regularExpressionWithPattern:@"^http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}/#[0-9a-f]{48}$" options:0 error:NULL];
    if (!line || ![pattern firstMatchInString:line options:0 range:NSMakeRange(0,line.length)]) {
        [self fail:@"本机服务未返回有效会话。 "]; return;
    }
    self.page = [NSURL URLWithString:line];
    if (![self local:self.page] || self.page.port.integerValue > 65535) { [self fail:@"本机地址异常。"]; return; }
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    [config.userContentController addScriptMessageHandler:self name:@"gardenExport"];
    self.view = [[WKWebView alloc] initWithFrame:self.window.contentView.bounds configuration:config];
    self.view.navigationDelegate = self;
    self.view.UIDelegate = self;
    self.window.contentView = self.view;
    self.window.title = title;
    [self.view loadRequest:[NSURLRequest requestWithURL:self.page]];
}

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    [self makeMenu];
    NSRect bounds = NSScreen.mainScreen.visibleFrame;
    NSRect size = NSMakeRect(0,0,MIN(bounds.size.width,1320),MIN(bounds.size.height,860));
    self.window = [[NSWindow alloc] initWithContentRect:size
        styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.releasedWhenClosed = NO;
    self.window.delegate = self;
    self.window.title = @"正在启动本机服务…";
    self.window.minSize = NSMakeSize(760,540);
    [self.window center];
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];

    NSFileManager *fm = NSFileManager.defaultManager;
    NSURL *files = NSBundle.mainBundle.resourceURL;
    NSURL *support = [[fm URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask] firstObject];
    NSURL *root = child(support,@"NightGardenConsoleWorkshop");
    if (![fm createDirectoryAtURL:root withIntermediateDirectories:YES attributes:nil error:NULL]) {
        [self fail:@"无法写入当前用户的应用支持目录。"]; return;
    }
    // Never replace data belonging to an existing local user.
    for (NSString *name in @[@"garden.json", @"data"]) {
        NSURL *dest = child(root,name);
        if (![fm fileExistsAtPath:dest.path] && ![fm copyItemAtURL:child(files,name) toURL:dest error:NULL]) {
            [self fail:@"缺少出厂配置或角色头像。"]; return;
        }
    }
#ifdef NIGHT_GARDEN_BUNDLED_NODE
    NSURL *bin = NSBundle.mainBundle.executableURL.URLByDeletingLastPathComponent;
    NSString *node = child(bin,@"node").path;
    if (![fm isExecutableFileAtPath:node]) { [self fail:@"缺少内置运行环境，请重新安装管理中心。"]; return; }
#else
    NSString *node = [[NSString stringWithContentsOfURL:child(files,@"node-path.txt") encoding:NSUTF8StringEncoding error:NULL]
        stringByTrimmingCharactersInSet:NSCharacterSet.newlineCharacterSet];
    if (!node.isAbsolutePath || ![fm isExecutableFileAtPath:node]) { [self fail:@"无法找到构建时使用的 Node.js。 "]; return; }
#endif
    self.owner = [NSPipe pipe];
    NSPipe *channel = [NSPipe pipe];
    self.service = [NSTask new];
    self.service.executableURL = [NSURL fileURLWithPath:node];
    self.service.currentDirectoryURL = files;
    self.service.arguments = @[child(files,@"desktop.mjs").path, root.path];
    self.service.standardInput = self.owner;
    self.service.standardOutput = channel;
    self.service.standardError = NSFileHandle.fileHandleWithNullDevice;
    NSMutableDictionary *env = [NSProcessInfo.processInfo.environment mutableCopy];
    [env removeObjectsForKeys:@[@"NODE_OPTIONS",@"NODE_PATH",@"NODE_DEBUG"]];
    self.service.environment = env;
    __weak Garden *weakSelf = self;
    self.service.terminationHandler = ^(NSTask *task) {
        dispatch_async(dispatch_get_main_queue(), ^{ [weakSelf fail:@"本机管理服务已退出。"]; });
    };
    if (![self.service launchAndReturnError:NULL]) { [self fail:@"无法加载 Node.js。"]; return; }
    NSError *writeError = nil;
    if (![self.owner.fileHandleForWriting writeData:[@"start\n" dataUsingEncoding:NSASCIIStringEncoding] error:&writeError]) {
        [self fail:@"启动通道不可用。 "]; return;
    }
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0), ^{
        NSMutableData *bytes = [NSMutableData data];
        while (bytes.length < 129) {
            NSData *part = [channel.fileHandleForReading readDataOfLength:1];
            if (!part.length || *((const unsigned char *)part.bytes) == 10) break;
            [bytes appendData:part];
        }
        NSString *line = [[NSString alloc] initWithData:bytes encoding:NSASCIIStringEncoding];
        dispatch_async(dispatch_get_main_queue(), ^{ [weakSelf showPage:line]; });
    });
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 28*NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        if (!weakSelf.page) [weakSelf fail:@"等待本机服务超时。"];
    });
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        __attribute__((objc_precise_lifetime)) Garden *delegate = [Garden new];
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        app.delegate = delegate;
        [app run];
        (void)delegate;
    }
    return 0;
}
