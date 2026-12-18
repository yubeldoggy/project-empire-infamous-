/* Declarations only: unused paths must be eliminated or fail linking. */
#include <stddef.h>
typedef struct empire_file FILE;
extern FILE *stderr;
int fprintf(FILE *, const char *, ...);
int fflush(FILE *);
int snprintf(char *, size_t, const char *, ...);
