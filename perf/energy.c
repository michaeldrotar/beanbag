// Prints the watts that the graphics chip, the processor and the memory of an Apple Mac used over some seconds, as JSON.
// Usage: energy SECONDS
#include <CoreFoundation/CoreFoundation.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
typedef struct IOReportSubscriptionRef* Sub;
CFMutableDictionaryRef IOReportCopyChannelsInGroup(CFStringRef, CFStringRef, uint64_t, uint64_t, uint64_t);
Sub IOReportCreateSubscription(void*, CFMutableDictionaryRef, CFMutableDictionaryRef*, uint64_t, CFTypeRef);
CFDictionaryRef IOReportCreateSamples(Sub, CFMutableDictionaryRef, CFTypeRef);
CFDictionaryRef IOReportCreateSamplesDelta(CFDictionaryRef, CFDictionaryRef, CFTypeRef);
int64_t IOReportSimpleGetIntegerValue(CFDictionaryRef, int);
CFStringRef IOReportChannelGetChannelName(CFDictionaryRef);
CFStringRef IOReportChannelGetUnitLabel(CFDictionaryRef);
int main(int c, char** v) {
  double secs = c > 1 ? atof(v[1]) : 1;
  CFMutableDictionaryRef ch = IOReportCopyChannelsInGroup(CFSTR("Energy Model"), NULL, 0, 0, 0), out = NULL;
  Sub s = IOReportCreateSubscription(NULL, ch, &out, 0, NULL);
  if (!s) return 1;
  CFDictionaryRef a = IOReportCreateSamples(s, out, NULL); usleep(secs * 1e6);
  CFDictionaryRef d = IOReportCreateSamplesDelta(a, IOReportCreateSamples(s, out, NULL), NULL);
  CFArrayRef arr = CFDictionaryGetValue(d, CFSTR("IOReportChannels"));
  printf("{");
  int first = 1;
  for (CFIndex i = 0; i < CFArrayGetCount(arr); i++) {
    CFDictionaryRef x = CFArrayGetValueAtIndex(arr, i); char n[128], u[32] = "";
    CFStringGetCString(IOReportChannelGetChannelName(x), n, 128, kCFStringEncodingUTF8);
    CFStringRef ul = IOReportChannelGetUnitLabel(x); if (ul) CFStringGetCString(ul, u, 32, kCFStringEncodingUTF8);
    double e = IOReportSimpleGetIntegerValue(x, 0);
    if (strstr(u, "nJ")) e /= 1e6; else if (strstr(u, "uJ")) e /= 1e3;
    if (strcmp(n, "GPU Energy") && strcmp(n, "CPU Energy") && strncmp(n, "DRAM", 4) && strncmp(n, "GPU", 3) && strncmp(n, "DISP", 4)) continue;
    printf("%s\"%s\":%.3f", first ? "" : ",", n, e / 1000 / secs); first = 0;
  }
  printf("}\n");
}
