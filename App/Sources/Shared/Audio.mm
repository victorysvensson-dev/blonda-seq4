// BLONDA SEQ.4 – ljudbryggan (se Audio.h)
#import "Audio.h"
#import <AVFoundation/AVFoundation.h>
#import <TargetConditionals.h>

@implementation BLONDAAudio {
    AVAudioEngine* _av;
    AVAudioSourceNode* _src;
    bs4_engine* _eng;
    double _sr;
    BOOL _running;
    float _monoR[8192];   // högerkanalen när ljudkortet bara har en kanal (ingen allokering på ljudtråden)
}
- (instancetype)init {
    if ((self = [super init])) { _eng = bs4_create(); _sr = 48000; bs4_prepare(_eng, _sr); }
    return self;
}
- (void)dealloc { [self stop]; bs4_destroy(_eng); }
- (bs4_engine*)engine { return _eng; }
- (double)sampleRate { return _sr; }
- (BOOL)running { return _running; }

- (NSString*)start {
    if (_running) return nil;
#if TARGET_OS_IPHONE
    AVAudioSession* ses = [AVAudioSession sharedInstance]; NSError* se = nil;
    [ses setCategory:AVAudioSessionCategoryPlayback withOptions:AVAudioSessionCategoryOptionMixWithOthers error:&se];
    [ses setPreferredSampleRate:48000 error:nil]; [ses setPreferredIOBufferDuration:0.005 error:nil];
    [ses setActive:YES error:&se];
#endif
    _av = [[AVAudioEngine alloc] init];
    AVAudioFormat* out = [_av.outputNode outputFormatForBus:0];
    _sr = out.sampleRate > 1000 ? out.sampleRate : 48000;
    bs4_prepare(_eng, _sr);   // samma frekvens som ljudkortet: ingen omsampling på vägen ut
    AVAudioFormat* fmt = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:_sr channels:2];
    bs4_engine* eng = _eng; float* monoR = _monoR;
    _src = [[AVAudioSourceNode alloc] initWithFormat:fmt renderBlock:^OSStatus(BOOL* isSilence, const AudioTimeStamp* ts, AVAudioFrameCount n, AudioBufferList* abl) {
        float* L = (float*)abl->mBuffers[0].mData; const BOOL stereo = abl->mNumberBuffers > 1;
        float* R = stereo ? (float*)abl->mBuffers[1].mData : monoR;
        if (!stereo && n > 8192) n = 8192;
        bs4_process(eng, L, R, (int)n);
        if (!stereo) for (AVAudioFrameCount i = 0; i < n; ++i) L[i] = .5f * (L[i] + R[i]);
        *isSilence = NO; return noErr;
    }];
    [_av attachNode:_src];
    [_av connect:_src to:_av.mainMixerNode format:fmt];
    [_av connect:_av.mainMixerNode to:_av.outputNode format:nil];
    _av.mainMixerNode.outputVolume = 1;
    NSError* err = nil;
    [_av prepare];
    if (![_av startAndReturnError:&err]) { _av = nil; _src = nil; return err.localizedDescription ?: @"could not start audio"; }
    _running = YES;
    return nil;
}
- (void)stop { if (_av) { [_av stop]; _av = nil; _src = nil; } _running = NO; }
@end
