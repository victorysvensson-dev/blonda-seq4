// BLONDA SEQ.4 – ljudbryggan: CoreAudio (AVAudioEngine med en källnod) → motorn. Ljudtråden anropar bara bs4_process.
#import <Foundation/Foundation.h>
#include "blonda/seq4_c.h"

NS_ASSUME_NONNULL_BEGIN
@interface BLONDAAudio : NSObject
@property (nonatomic, readonly) bs4_engine* engine;
@property (nonatomic, readonly) double sampleRate;
@property (nonatomic, readonly) BOOL running;
- (instancetype)init;
/// startar ljudet i enhetens egen samplingsfrekvens; nil = lyckades, annars felet
- (NSString* _Nullable)start;
- (void)stop;
@end
NS_ASSUME_NONNULL_END
