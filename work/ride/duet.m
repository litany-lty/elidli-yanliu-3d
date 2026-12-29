#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

// Offscreen WebGL output from the game's deterministic capture build.
@interface Renderer : NSObject<WKScriptMessageHandler,WKScriptMessageHandlerWithReply,WKNavigationDelegate>
@property (strong) NSFileHandle *target;
@end

@implementation Renderer
- (void)userContentController:(WKUserContentController *)controller
      didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(void (^)(id,NSString *))reply {
    int delay=MIN(100,MAX(0,[message.body intValue]));
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,delay*NSEC_PER_MSEC),
                   dispatch_get_main_queue(),^{reply(@YES,nil);});
}
- (void)userContentController:(WKUserContentController *)controller
      didReceiveScriptMessage:(WKScriptMessage *)message {
    NSString *value=message.body;
    if([value isEqualToString:@"snapshot"]){
        WKSnapshotConfiguration *config=[WKSnapshotConfiguration new];
        config.snapshotWidth=@(message.webView.frame.size.width);
        config.afterScreenUpdates=NO;
        [message.webView takeSnapshotWithConfiguration:config completionHandler:^(NSImage *shot,NSError *error) {
            if(!shot){fprintf(stderr,"Snapshot error %s\n",error.localizedDescription.UTF8String);exit(4);}
            NSBitmapImageRep *bits=[[NSBitmapImageRep alloc] initWithData:shot.TIFFRepresentation];
            NSData *jpg=[bits representationUsingType:NSBitmapImageFileTypeJPEG properties:@{NSImageCompressionFactor:@.93}];
            [self.target writeData:jpg];
            [self.target closeFile];
            fprintf(stderr,"complete\n");
            exit(0);
        }];
        return;
    }
    if ([value hasPrefix:@"part "]) {
        NSData *bytes=[[NSData alloc] initWithBase64EncodedString:[value substringFromIndex:5] options:0];
        if (!bytes.length) exit(4);
        NSError *err=nil;
        if (![self.target writeData:bytes error:&err]) {
            fprintf(stderr,"%s\n",err.localizedDescription.UTF8String);
            exit(5);
        }
        return;
    }
    fprintf(stderr,"%s\n",value.UTF8String);
    if ([value hasPrefix:@"error "]) exit(3);
    if ([value isEqual:@"complete"]) {
        [self.target closeFile];
        exit(0);
    }
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)renderer {
    fprintf(stderr,"Render pipeline stopped\n");
    exit(2);
}
- (void)webView:(WKWebView *)renderer didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    fprintf(stderr,"%s\n",error.localizedDescription.UTF8String);
    exit(2);
}
@end

int main(int argc,char **argv) {
  @autoreleasepool {
    if(argc!=3)return 1;
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
    NSString *folder=@"work/ride";
    NSString *name=@(argv[2]);
    if(![name.lastPathComponent isEqual:name])return 1;
    Renderer *sink=[Renderer new];
    if([name isEqualToString:@"-"]){
        sink.target=NSFileHandle.fileHandleWithStandardOutput;
    }else{
        NSString *path=[folder stringByAppendingPathComponent:name];
        int fd=open(path.fileSystemRepresentation,O_CREAT|O_WRONLY|O_EXCL,0644);
        if(fd<0){perror("output");return 1;}
        sink.target=[[NSFileHandle alloc] initWithFileDescriptor:fd closeOnDealloc:YES];
    }
    WKWebViewConfiguration *options=[WKWebViewConfiguration new];
    options.websiteDataStore=[WKWebsiteDataStore nonPersistentDataStore];
    options.preferences.inactiveSchedulingPolicy=WKInactiveSchedulingPolicyNone;
    [options.userContentController addScriptMessageHandler:sink name:@"render"];
    [options.userContentController addScriptMessageHandlerWithReply:sink contentWorld:WKContentWorld.pageWorld name:@"pace"];
    NSString *mode=@(argv[1]);
    BOOL game=[mode isEqualToString:@"smoke"]||[mode isEqualToString:@"bell"];
    BOOL mobile=[mode isEqualToString:@"mobile"];
    BOOL compare=mobile||[mode isEqualToString:@"compare"];
    if(game||compare) {
        NSString *script=game?@"duet.js":@"compare.js";
        NSString *content=[NSString stringWithContentsOfFile:[folder stringByAppendingPathComponent:script]
            encoding:NSUTF8StringEncoding error:nil];
        if(!content)return 7;
        [options.userContentController addUserScript:[[WKUserScript alloc]
           initWithSource:content injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    }
    WKWebView *surface=[[WKWebView alloc] initWithFrame:NSMakeRect(0,0,640,360) configuration:options];
    if(compare)surface.frame=mobile?NSMakeRect(0,0,390,844):NSMakeRect(0,0,1440,940);
    surface.navigationDelegate=sink;
    NSString *source=[folder stringByAppendingPathComponent:@"native.html"];
    if(game)source=@"outputs/烟柳·凝光云隐.html";
    if(compare)source=@"outputs/烟柳·凝光对照.html";
    NSURL *file=[NSURL fileURLWithPath:source];
    NSURLComponents *url=[NSURLComponents componentsWithURL:file.absoluteURL resolvingAgainstBaseURL:YES];
    url.fragment=@(argv[1]);
    if ([url.fragment isEqualToString:@"bell"]) url.query=@"bell";
    [surface loadFileURL:url.URL allowingReadAccessToURL:file.absoluteURL];
    [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:1080]];
    fprintf(stderr,"Render time exceeded %s\n",surface.title.UTF8String);
    return 6;
  }
}
