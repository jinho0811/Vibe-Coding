/*
 * EIS Application Developed by DAEATI
 *
 * Copyright (c) 2025 DAEATI co.,ltd
 * All rights reserved.
 */

/**
 * Common type definitions for RAM Analyzer (T1 Tool).
 * Defines platform-independent integer and float types,
 * boolean type, error codes, and data structures used
 * across all modules of the RAM Analyzer.
 *
 * @author   DAEATI SW Team
 * @version  $Revision: 1.0$
 * @see      RAMS-601-15-ST001 SW Coding Standard v3.6
 */

#ifndef _RAM_TYPES_H_
#define _RAM_TYPES_H_

#include <stdint.h>

/* ---------------------------------------------------------------------------
 * Primitive type definitions (MISRA-C Rule 6.3 / Dir 4.6)
 * --------------------------------------------------------------------------- */
typedef uint8_t     uint8;
typedef uint16_t    uint16;
typedef uint32_t    uint32;
typedef int8_t      int8;
typedef int16_t     int16;
typedef int32_t     int32;
typedef float       float32;
typedef double      float64;

/* ---------------------------------------------------------------------------
 * Boolean type
 * --------------------------------------------------------------------------- */
typedef uint8   Bool;

#define TRUE    (1U)
#define FALSE   (0U)

/* ---------------------------------------------------------------------------
 * Constants
 * --------------------------------------------------------------------------- */
#define HOURS_PER_YEAR          (8760U)         /* Hours in one year              */
#define MAX_SPARE_SEARCH        (200U)          /* Maximum spare quantity search  */
#define MAX_ITEM_NAME_LEN       (64U)           /* Maximum length of item name    */
#define MAX_ITEMS               (50U)           /* Maximum number of items        */
#define MIN_FAILURE_RATE        (1.0E-12)       /* Minimum valid failure rate     */
#define MAX_FAILURE_RATE        (1.0)           /* Maximum valid failure rate     */
#define MIN_MTTR_HOURS          (0.0)           /* Minimum MTTR (hours)           */
#define MAX_MTTR_HOURS          (8760.0)        /* Maximum MTTR (hours)           */
#define MIN_CONFIDENCE          (0.5)           /* Minimum confidence level       */
#define MAX_CONFIDENCE          (0.9999)        /* Maximum confidence level       */
#define MIN_SUPPORT_YEARS       (1U)            /* Minimum support years          */
#define MAX_SUPPORT_YEARS       (50U)           /* Maximum support years          */
#define MIN_QUANTITY            (1U)            /* Minimum item quantity          */
#define MAX_QUANTITY            (10000U)        /* Maximum item quantity          */

/* ---------------------------------------------------------------------------
 * Error code definitions
 * --------------------------------------------------------------------------- */
typedef enum
{
    ERR_NONE                = 0,    /* No error                               */
    ERR_INVALID_PARAM       = 1,    /* Invalid input parameter                */
    ERR_DIVISION_BY_ZERO    = 2,    /* Division by zero detected              */
    ERR_OUT_OF_RANGE        = 3,    /* Value out of acceptable range          */
    ERR_BUFFER_OVERFLOW     = 4,    /* Buffer overflow prevented              */
    ERR_FILE_OPEN           = 5,    /* File open failure                      */
    ERR_FILE_WRITE          = 6,    /* File write failure                     */
    ERR_NO_CONVERGENCE      = 7     /* Numerical solution did not converge    */
} ErrCode;

/* ---------------------------------------------------------------------------
 * Single RAM item data structure
 * --------------------------------------------------------------------------- */
typedef struct
{
    char        aName[MAX_ITEM_NAME_LEN];   /* Item name (UTF-8)              */
    uint32      uQuantity;                  /* Number of installed items      */
    float64     dFailureRate;               /* Failure rate (failures/hour)   */
    float64     dMttr;                      /* Mean Time To Repair (hours)    */
    float64     dTargetConfidence;          /* Target confidence level (0~1)  */
    uint32      uSupportYears;              /* Support period (years)         */
    uint32      uReturnPeriod;              /* Return/replenishment period    */
} RamItem;

/* ---------------------------------------------------------------------------
 * Calculated result for a single item
 * --------------------------------------------------------------------------- */
typedef struct
{
    float64     dMtbf;                  /* Mean Time Between Failures (hours) */
    float64     dSystemMtbf;            /* System MTBF considering quantity   */
    float64     dAvailability;          /* Availability (percent)             */
    float64     dExpectedFailures;      /* Expected failures in support period */
    uint32      uSpareQuantity;         /* Required spare parts quantity      */
    float64     dAchievedConfidence;    /* Achieved confidence level (0~1)    */
    ErrCode     eStatus;                /* Calculation status                 */
} RamResult;

/* ---------------------------------------------------------------------------
 * Full analysis session data
 * --------------------------------------------------------------------------- */
typedef struct
{
    RamItem     atItems[MAX_ITEMS];     /* Array of RAM items                 */
    RamResult   atResults[MAX_ITEMS];   /* Array of calculation results       */
    uint32      uItemCount;             /* Number of valid items              */
    float64     dTargetConfidence;      /* Global target confidence level     */
} RamSession;

#endif /* _RAM_TYPES_H_ */
