// CI only. Use the real manager page, never display a window or request a game launch.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface Probe : NSObject <WKScriptMessageHandler>
@end
@implementation Probe
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if (![message.body isEqual:@"ready"]) {
        fprintf(stderr, "WebKit rejected the local workbench request or game is unavailable.\n");
        exit(1);
    }
    puts("Verified WKWebView: packaged manager loaded and workbench POST and skin edit/reset passed.");
    exit(0);
}
@end

int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
        char line[160];
        if (!fgets(line,sizeof(line),stdin)) return 1;
        NSString *address = [[NSString stringWithUTF8String:line] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
        NSURL *url = [NSURL URLWithString:address];
        if (![url.host isEqualToString:@"127.0.0.1"] || !url.port || url.fragment.length != 48) return 1;
        WKWebViewConfiguration *config = [WKWebViewConfiguration new];
        config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
        [config.userContentController addScriptMessageHandler:[Probe new] name:@"result"];
        NSString *js = @"(() => { let phase = 0; const check = () => {"
          @"const nav = label => [...document.querySelectorAll('#nav button')].find(b => b.textContent.includes(label));"
          @"if (document.querySelector('#shell').inert) return;"
          @"if (phase === 0 && nav('3D 试验工作台')) { phase=1; nav('3D 试验工作台').click(); return; }"
          @"const status = document.querySelector('.wb-connection')?.textContent || '';"
          @"if (phase===1 && status.includes('试验独立运行')) {phase=2; nav('皮肤工坊').click(); return;}"
          @"const name = document.querySelector('.loom input[maxlength=\"32\"]');"
          @"if (phase===2 && name) { phase=3; name.value='CI test'; name.dispatchEvent(new Event('input'));"
          @"const dirty=document.title.startsWith('*');"
          @"[...document.querySelectorAll('.loom button')].find(b=>b.textContent.includes('还原编辑')).click();"
          @"window.webkit.messageHandlers.result.postMessage(dirty && !document.title.startsWith('*') ? 'ready' : 'skin'); }"
          @"else if (status.includes('仅接受本机')) window.webkit.messageHandlers.result.postMessage('denied'); };"
          @"new MutationObserver(check).observe(document, {childList:true, subtree:true, characterData:true,attributes:true,attributeFilter:['inert']}); check(); })();";
        [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:js injectionTime:WKUserScriptInjectionTimeAtDocumentEnd forMainFrameOnly:YES]];
        __attribute__((objc_precise_lifetime)) WKWebView *view = [[WKWebView alloc] initWithFrame:NSMakeRect(0,0,1320,860) configuration:config];
        [view loadRequest:[NSURLRequest requestWithURL:url]];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 60 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            fprintf(stderr, "WebKit workbench probe timed out.\n"); exit(1);
        });
        [NSApp run];
    }
    return 1;
}
