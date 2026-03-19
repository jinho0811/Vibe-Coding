/*
 * EIS Application Developed by DAEATI
 *
 * Copyright (c) 2025 DAEATI co.,ltd
 * All rights reserved.
 */

/**
 * RAM Analyzer main entry point with interactive user input.
 * Accepts user input for each RAM item, runs RAMS calculations,
 * and prints results to the console.
 * Coding standard: RAMS-601-15-ST001 v3.6 (Manual Code, Section 8.1~8.3)
 *
 * @author   DAEATI SW Team
 * @version  $Revision: 1.1$
 * @see      RAMS-601-15-ST001-SW Coding Standard.docx
 * @section  MODIFYINFO
 *           - 2025-08-11 / DAEATI SW Team : Initial release
 *           - 2025-08-12 / DAEATI SW Team : Added interactive input mode
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "ram_types.h"
#include "ram_calc.h"

/* ---------------------------------------------------------------------------
 * Local constants
 * --------------------------------------------------------------------------- */
#define SEPARATOR_LINE  "============================================================"
#define DASH_LINE       "------------------------------------------------------------"

/* ---------------------------------------------------------------------------
 * Local function prototypes
 * --------------------------------------------------------------------------- */
static void    PrintHeader(void);
static void    PrintResult(uint32 uIdx, const RamItem* ptItem, const RamResult* ptResult);
static void    PrintSummary(const RamSession* ptSession);
static ErrCode InputItem(RamItem* ptItem, uint32 uIdx);
static ErrCode InputSession(RamSession* ptSession);
static void    FlushInputBuffer(void);

/* ===========================================================================
 * Local functions
 * =========================================================================== */

/**
 * Flush remaining characters in stdin buffer.
 *
 * @author   DAEATI SW Team
 * @fn       static void FlushInputBuffer(void)
 * @return   none
 * @version  1.0
 */
static void FlushInputBuffer(void)
{
    int iCh;

    while ((iCh = getchar()) != '\n' && iCh != EOF)
    {
        /* discard characters until newline */
    }
}

/**
 * Print application header to console.
 *
 * @author   DAEATI SW Team
 * @fn       static void PrintHeader(void)
 * @return   none
 * @version  1.0
 */
static void PrintHeader(void)
{
    printf("\n%s\n", SEPARATOR_LINE);
    printf("  RAM Analyzer v1.1  (T1 Support Tool)\n");
    printf("  DAEATI Co., Ltd.\n");
    printf("  Coding Standard: RAMS-601-15-ST001 v3.6\n");
    printf("%s\n\n", SEPARATOR_LINE);
}

/**
 * Read and validate input for a single RAM item.
 *
 * @author   DAEATI SW Team
 * @fn       static ErrCode InputItem(RamItem* ptItem, uint32 uIdx)
 * @param    ptItem, [out] Item to fill
 * @param    uIdx,   [in]  Item index (1-based display)
 * @return   ERR_NONE on success, ERR_INVALID_PARAM on validation failure
 * @version  1.0
 */
static ErrCode InputItem(RamItem* ptItem, uint32 uIdx)
{
    int     iRead;
    ErrCode eResult;

    printf("\n--- Item %u ---\n", uIdx);

    /* 1. Item name */
    printf("  Item Name          : ");
    if (fgets(ptItem->aName, (int)MAX_ITEM_NAME_LEN, stdin) == NULL)
    {
        return ERR_INVALID_PARAM;
    }
    /* Remove trailing newline from fgets */
    ptItem->aName[strcspn(ptItem->aName, "\n")] = '\0';

    /* 2. Quantity */
    printf("  Quantity (ea)      : ");
    iRead = scanf("%u", &ptItem->uQuantity);
    FlushInputBuffer();
    if ((iRead != 1) ||
        (ptItem->uQuantity < MIN_QUANTITY) ||
        (ptItem->uQuantity > MAX_QUANTITY))
    {
        printf("  [ERROR] Invalid quantity. Range: %u ~ %u\n",
               MIN_QUANTITY, MAX_QUANTITY);
        return ERR_INVALID_PARAM;
    }

    /* 3. Failure rate */
    printf("  Failure Rate /hr   : ");
    iRead = scanf("%lf", &ptItem->dFailureRate);
    FlushInputBuffer();
    if ((iRead != 1) ||
        (ptItem->dFailureRate < MIN_FAILURE_RATE) ||
        (ptItem->dFailureRate > MAX_FAILURE_RATE))
    {
        printf("  [ERROR] Invalid failure rate. Range: %.1E ~ %.1f\n",
               MIN_FAILURE_RATE, MAX_FAILURE_RATE);
        return ERR_INVALID_PARAM;
    }

    /* 4. MTTR */
    printf("  MTTR (hours)       : ");
    iRead = scanf("%lf", &ptItem->dMttr);
    FlushInputBuffer();
    if ((iRead != 1) ||
        (ptItem->dMttr < MIN_MTTR_HOURS) ||
        (ptItem->dMttr > MAX_MTTR_HOURS))
    {
        printf("  [ERROR] Invalid MTTR. Range: %.1f ~ %.1f hours\n",
               MIN_MTTR_HOURS, MAX_MTTR_HOURS);
        return ERR_INVALID_PARAM;
    }

    /* 5. Support years */
    printf("  Support Years (yr) : ");
    iRead = scanf("%u", &ptItem->uSupportYears);
    FlushInputBuffer();
    if ((iRead != 1) ||
        (ptItem->uSupportYears < MIN_SUPPORT_YEARS) ||
        (ptItem->uSupportYears > MAX_SUPPORT_YEARS))
    {
        printf("  [ERROR] Invalid support years. Range: %u ~ %u\n",
               MIN_SUPPORT_YEARS, MAX_SUPPORT_YEARS);
        return ERR_INVALID_PARAM;
    }

    /* 6. Return period */
    printf("  Return Period (mo) : ");
    iRead = scanf("%u", &ptItem->uReturnPeriod);
    FlushInputBuffer();
    if (iRead != 1)
    {
        printf("  [ERROR] Invalid return period.\n");
        return ERR_INVALID_PARAM;
    }

    eResult = ERR_NONE;

    return eResult;
}

/**
 * Read all session inputs from the user.
 *
 * @author   DAEATI SW Team
 * @fn       static ErrCode InputSession(RamSession* ptSession)
 * @param    ptSession, [out] Session to fill
 * @return   ERR_NONE on success, ERR_INVALID_PARAM on failure
 * @version  1.0
 */
static ErrCode InputSession(RamSession* ptSession)
{
    int     iRead;
    uint32  uIdx;
    ErrCode eResult;

    (void)memset(ptSession, 0, sizeof(RamSession));

    /* 1. Target confidence level */
    printf("Target Confidence (%%) : ");
    iRead = scanf("%lf", &ptSession->dTargetConfidence);
    FlushInputBuffer();

    /* Convert percent to ratio if user entered e.g. 95 instead of 0.95 */
    if ((ptSession->dTargetConfidence > 1.0) &&
        (ptSession->dTargetConfidence <= 100.0))
    {
        ptSession->dTargetConfidence /= 100.0;
    }

    if ((iRead != 1) ||
        (ptSession->dTargetConfidence < MIN_CONFIDENCE) ||
        (ptSession->dTargetConfidence > MAX_CONFIDENCE))
    {
        printf("[ERROR] Invalid confidence. Enter value between 50 and 99.99\n");
        return ERR_INVALID_PARAM;
    }

    /* 2. Number of items */
    printf("Number of Items       : ");
    iRead = scanf("%u", &ptSession->uItemCount);
    FlushInputBuffer();
    if ((iRead != 1) ||
        (ptSession->uItemCount == 0U) ||
        (ptSession->uItemCount > MAX_ITEMS))
    {
        printf("[ERROR] Invalid item count. Range: 1 ~ %u\n", MAX_ITEMS);
        return ERR_INVALID_PARAM;
    }

    /* 3. Input each item */
    eResult = ERR_NONE;
    for (uIdx = 0U; uIdx < ptSession->uItemCount; uIdx++)
    {
        eResult = InputItem(&ptSession->atItems[uIdx], uIdx + 1U);

        if (eResult != ERR_NONE)
        {
            printf("[ERROR] Item %u input failed. Please restart.\n", uIdx + 1U);
            break;
        }

        /* Apply session-level target confidence to each item */
        ptSession->atItems[uIdx].dTargetConfidence = ptSession->dTargetConfidence;
    }

    return eResult;
}

/**
 * Print calculation result for a single item.
 *
 * @author   DAEATI SW Team
 * @fn       static void PrintResult(uint32 uIdx, const RamItem* ptItem, const RamResult* ptResult)
 * @param    uIdx,     [in] Item index (0-based)
 * @param    ptItem,   [in] Input RAM item
 * @param    ptResult, [in] Calculation result
 * @return   none
 * @version  1.0
 */
static void PrintResult(uint32 uIdx, const RamItem* ptItem, const RamResult* ptResult)
{
    if ((ptItem == NULL) || (ptResult == NULL))
    {
        return;
    }

    printf("\n[Result %u] %s\n", uIdx + 1U, ptItem->aName);
    printf("%s\n", DASH_LINE);

    if (ptResult->eStatus != ERR_NONE)
    {
        printf("  ERROR: Calculation failed (ErrCode = %d)\n", (int)ptResult->eStatus);
        return;
    }

    printf("  Quantity          : %u ea\n",     ptItem->uQuantity);
    printf("  Failure Rate      : %.4E /hr\n",  ptItem->dFailureRate);
    printf("  MTTR              : %.1f hr\n",    ptItem->dMttr);
    printf("  ----\n");
    printf("  MTBF (item)       : %.1f hr\n",   ptResult->dMtbf);
    printf("  MTBF (system)     : %.1f hr\n",   ptResult->dSystemMtbf);
    printf("  Availability      : %.4f %%\n",   ptResult->dAvailability);
    printf("  ----\n");
    printf("  Support Years     : %u yr\n",     ptItem->uSupportYears);
    printf("  Target Conf.      : %.2f %%\n",   ptItem->dTargetConfidence * 100.0);
    printf("  Expected Failures : %.4f\n",      ptResult->dExpectedFailures);
    printf("  Spare Quantity    : %u ea\n",     ptResult->uSpareQuantity);
    printf("  Achieved Conf.    : %.4f %%\n",  ptResult->dAchievedConfidence * 100.0);
}

/**
 * Print session summary to console.
 *
 * @author   DAEATI SW Team
 * @fn       static void PrintSummary(const RamSession* ptSession)
 * @param    ptSession, [in] Full analysis session
 * @return   none
 * @version  1.0
 */
static void PrintSummary(const RamSession* ptSession)
{
    uint32 uIdx;
    uint32 uTotalSpare;
    uint32 uErrorCount;

    if (ptSession == NULL)
    {
        return;
    }

    uTotalSpare = 0U;
    uErrorCount = 0U;

    for (uIdx = 0U; uIdx < ptSession->uItemCount; uIdx++)
    {
        if (ptSession->atResults[uIdx].eStatus == ERR_NONE)
        {
            uTotalSpare += ptSession->atResults[uIdx].uSpareQuantity;
        }
        else
        {
            uErrorCount++;
        }
    }

    printf("\n%s\n", SEPARATOR_LINE);
    printf("  SUMMARY\n");
    printf("%s\n", DASH_LINE);
    printf("  Total Items       : %u\n",   ptSession->uItemCount);
    printf("  Error Items       : %u\n",   uErrorCount);
    printf("  Total Spare Parts : %u ea\n", uTotalSpare);
    printf("  Target Confidence : %.2f %%\n", ptSession->dTargetConfidence * 100.0);
    printf("%s\n\n", SEPARATOR_LINE);
}

/* ===========================================================================
 * Main entry point
 * =========================================================================== */

/**
 * RAM Analyzer main entry point.
 *
 * @author   DAEATI SW Team
 * @fn       int main(void)
 * @return   0 on success, 1 on error
 * @version  1.1
 */
int main(void)
{
    RamSession  tSession;
    uint32      uIdx;
    int         iReturnCode;
    ErrCode     eResult;

    iReturnCode = 0;

    /* Step 1: Print application header */
    PrintHeader();

    /* Step 2: Get user input */
    printf("[INPUT] Enter analysis parameters\n");
    printf("%s\n", DASH_LINE);

    eResult = InputSession(&tSession);

    if (eResult != ERR_NONE)
    {
        printf("\n[ERROR] Input failed. Program terminated.\n");
        iReturnCode = 1;
    }
    else
    {
        /* Step 3: Run calculations */
        RamCalcSession(&tSession);

        /* Step 4: Print results */
        printf("\n\n[RESULTS]\n");
        printf("%s\n", SEPARATOR_LINE);

        for (uIdx = 0U; uIdx < tSession.uItemCount; uIdx++)
        {
            PrintResult(uIdx, &tSession.atItems[uIdx], &tSession.atResults[uIdx]);

            if (tSession.atResults[uIdx].eStatus != ERR_NONE)
            {
                iReturnCode = 1;
            }
        }

        /* Step 5: Print summary */
        PrintSummary(&tSession);
    }

    printf("Press Enter to exit...");
    FlushInputBuffer();
    (void)getchar();

    return iReturnCode;
}
