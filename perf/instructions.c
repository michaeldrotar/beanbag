// Prints how many instructions some processes have run so far, in all, on a Mac.
// Usage: instructions PID...
#include <libproc.h>
#include <stdio.h>
#include <stdlib.h>
int main(int c, char** v) {
  unsigned long long all = 0;
  for (int i = 1; i < c; i++) {
    struct rusage_info_v4 used;
    if (!proc_pid_rusage(atoi(v[i]), RUSAGE_INFO_V4, (rusage_info_t*)&used)) all += used.ri_instructions;
  }
  printf("%llu\n", all);
}
