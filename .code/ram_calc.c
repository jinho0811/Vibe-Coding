/*
 * EIS Application Developed by DAEATI
 *
 * Copyright (c) 2025 DAEATI co.,ltd
 * All rights reserved.
 */

/**
 * RAM Analyzer calculation module implementation.
 * Implements MTBF, availability, and spare parts calculations
 * based on Poisson distribution for RAMS analysis (T1 tool).
 * Coding standard: RAMS-601-15-ST001 v3.6 (Manual Code, Section 8.1~8.3)
 *
 * @author   DAEATI SW Team
 * @version  $Revision: 1.0$
 * @see      RAMS-601-15-ST001-SW Coding Standard.docx
 * @section  MODIFYINFO
 *           - 2025-08-11 / DAEATI SW Team : Initial release
 */

#include <math.h>
#include <string.h>

#include "ram_calc.h"

/* ---------------------------------------------------------------------------
 * Local constants
 * --------------------------------------------------------------------------- */
#define EPSILON         (1.0E-15)   /* Floating-point near-zero threshold */
#define POISSON_LOG_THR (700.0)     /* Log-space sum overflow threshold   */

/* ---------------------------------------------------------------------------
 * Local function prototypes
 * --------------------------------------------------------------------------- */
static float64 CalcPoissonCdf(float64 dMu, uint32 uN);
static Bool    IsNearZero(float64 dVal);

/* ===========================================================================
 * Local functions
 * =========================================================================== */

/**
 * Check whether a double value is near zero (within EPSILON).
 *
 * @author   DAEATI SW Team
 * @fn       static Bool IsNearZero(float64 dVal)
 * @param    dVal, [in] Value to check
 * @return   TRUE if |dVal| < EPSILON, FALSE otherwise
 * @version  1.0
 */
static Bool IsNearZero(float64 dVal)
{
    Bool bResult;

    if (dVal < 0.0)
    {
        dVal = -dVal;
    }

    if (dVal < EPSILON)
    {
        bResult = TRUE;
    }
    else
    {
        bResult = FALSE;
    }

    return bResult;
}

/**
 * Calculate Poisson cumulative distribution function P(X <= n).
 * Uses log-space summation to avoid numeric overflow for large mu.
 *
 * @author   DAEATI SW Team
 * @fn       static float64 CalcPoissonCdf(float64 dMu, uint32 uN)
 * @param    dMu, [in] Poisson mean (expected failures), must be >= 0
 * @param    uN,  [in] Upper bound (spare quantity)
 * @return   Cumulative probability P(X <= n), range [0.0, 1.0]
 * @version  1.0
 */
static float64 CalcPoissonCdf(float64 dMu, uint32 uN)
{
    float64 dCdf;
    float64 dLogProb;
    float64 dLogMu;
    uint32  uK;

    /* Guard: mu <= 0 means P(X=0)=1 */
    if (IsNearZero(dMu) || (dMu < 0.0))
    {
        return 1.0;
    }

    dLogMu   = log(dMu);
    dLogProb = -dMu;        /* log P(X=0) = -mu */
    dCdf     = exp(dLogProb);

    for (uK = 1U; uK <= uN; uK++)
    {
        /* log P(X=k) = log P(X=k-1) + log(mu) - log(k) */
        dLogProb += dLogMu - log((float64)uK);

        if (dLogProb < -POISSON_LOG_THR)
        {
            break; /* Contribution negligible — exit early */
        }

        dCdf += exp(dLogProb);

        /* Clamp to [0, 1] to prevent floating-point creep */
        if (dCdf >= 1.0)
        {
            dCdf = 1.0;
            break;
        }
    }

    return dCdf;
}

/* ===========================================================================
 * Public functions
 * =========================================================================== */

/**
 * Validate a single RAM item's input parameters.
 *
 * @author   DAEATI SW Team
 * @fn       ErrCode RamValidateItem(const RamItem* ptItem)
 * @param    ptItem, [in] Pointer to RamItem to validate
 * @return   ERR_NONE if valid, ERR_INVALID_PARAM or ERR_OUT_OF_RANGE otherwise
 * @version  1.0
 */
ErrCode RamValidateItem(const RamItem* ptItem)
{
    ErrCode eResult;

    if (ptItem == NULL)
    {
        eResult = ERR_INVALID_PARAM;
    }
    else if ((ptItem->dFailureRate < MIN_FAILURE_RATE) ||
             (ptItem->dFailureRate > MAX_FAILURE_RATE))
    {
        eResult = ERR_OUT_OF_RANGE;
    }
    else if ((ptItem->dMttr < MIN_MTTR_HOURS) ||
             (ptItem->dMttr > MAX_MTTR_HOURS))
    {
        eResult = ERR_OUT_OF_RANGE;
    }
    else if ((ptItem->dTargetConfidence < MIN_CONFIDENCE) ||
             (ptItem->dTargetConfidence > MAX_CONFIDENCE))
    {
        eResult = ERR_OUT_OF_RANGE;
    }
    else if ((ptItem->uSupportYears < MIN_SUPPORT_YEARS) ||
             (ptItem->uSupportYears > MAX_SUPPORT_YEARS))
    {
        eResult = ERR_OUT_OF_RANGE;
    }
    else if ((ptItem->uQuantity < MIN_QUANTITY) ||
             (ptItem->uQuantity > MAX_QUANTITY))
    {
        eResult = ERR_OUT_OF_RANGE;
    }
    else
    {
        eResult = ERR_NONE;
    }

    return eResult;
}

/**
 * Calculate MTBF from failure rate for a single item.
 *
 * @author   DAEATI SW Team
 * @fn       ErrCode RamCalcMtbf(float64 dFailureRate, float64* pdMtbf)
 * @param    dFailureRate, [in]  Failure rate (failures/hour)
 * @param    pdMtbf,       [out] Calculated MTBF (hours)
 * @return   ERR_NONE, ERR_INVALID_PARAM, or ERR_DIVISION_BY_ZERO
 * @version  1.0
 */
ErrCode RamCalcMtbf(float64 dFailureRate, float64* pdMtbf)
{
    ErrCode eResult;

    if (pdMtbf == NULL)
    {
        eResult = ERR_INVALID_PARAM;
    }
    else if (IsNearZero(dFailureRate) || (dFailureRate <= 0.0))
    {
        eResult         = ERR_DIVISION_BY_ZERO;
        *pdMtbf         = 0.0;
    }
    else
    {
        *pdMtbf = 1.0 / dFailureRate;
        eResult = ERR_NONE;
    }

    return eResult;
}

/**
 * Calculate system MTBF considering installed quantity.
 *
 * @author   DAEATI SW Team
 * @fn       ErrCode RamCalcSystemMtbf(float64 dItemMtbf, uint32 uQuantity, float64* pdSysMtbf)
 * @param    dItemMtbf,  [in]  MTBF of a single item (hours)
 * @param    uQuantity,  [in]  Number of installed items
 * @param    pdSysMtbf,  [out] System MTBF (hours)
 * @return   ERR_NONE, ERR_INVALID_PARAM, or ERR_DIVISION_BY_ZERO
 * @version  1.0
 */
ErrCode RamCalcSystemMtbf(float64 dItemMtbf, uint32 uQuantity, float64* pdSysMtbf)
{
    ErrCode eResult;

    if (pdSysMtbf == NULL)
    {
        eResult = ERR_INVALID_PARAM;
    }
    else if (uQuantity == 0U)
    {
        eResult     = ERR_DIVISION_BY_ZERO;
        *pdSysMtbf  = 0.0;
    }
    else if (IsNearZero(dItemMtbf) || (dItemMtbf <= 0.0))
    {
        eResult     = ERR_INVALID_PARAM;
        *pdSysMtbf  = 0.0;
    }
    else
    {
        /* System failure rate = quantity * item failure rate
         * System MTBF = item MTBF / quantity (series model) */
        *pdSysMtbf = dItemMtbf / (float64)uQuantity;
        eResult    = ERR_NONE;
    }

    return eResult;
}

/**
 * Calculate availability from MTBF and MTTR.
 *
 * @author   DAEATI SW Team
 * @fn       ErrCode RamCalcAvailability(float64 dMtbf, float64 dMttr, float64* pdAvail)
 * @param    dMtbf,   [in]  MTBF (hours)
 * @param    dMttr,   [in]  MTTR (hours)
 * @param    pdAvail, [out] Availability (percent, 0.0~100.0)
 * @return   ERR_NONE, ERR_INVALID_PARAM, or ERR_DIVISION_BY_ZERO
 * @version  1.0
 */
ErrCode RamCalcAvailability(float64 dMtbf, float64 dMttr, float64* pdAvail)
{
    ErrCode eResult;
    float64 dDenom;

    if (pdAvail == NULL)
    {
        eResult = ERR_INVALID_PARAM;
    }
    else if (IsNearZero(dMtbf) || (dMtbf <= 0.0))
    {
        eResult  = ERR_INVALID_PARAM;
        *pdAvail = 0.0;
    }
    else
    {
        dDenom = dMtbf + dMttr; /* MTTR=0 is allowed (perfect repair) */

        if (IsNearZero(dDenom))
        {
            eResult  = ERR_DIVISION_BY_ZERO;
            *pdAvail = 0.0;
        }
        else
        {
            *pdAvail = (dMtbf / dDenom) * 100.0;
            eResult  = ERR_NONE;
        }
    }

    return eResult;
}

/**
 * Calculate expected number of failures in a support period.
 *
 * @author   DAEATI SW Team
 * @fn       ErrCode RamCalcExpectedFailures(float64 dSysMtbf, uint32 uYears, float64* pdExpected)
 * @param    dSysMtbf,  [in]  System MTBF (hours)
 * @param    uYears,    [in]  Support period (years)
 * @param    pdExpected,[out] Expected failures in period
 * @return   ERR_NONE or ERR_INVALID_PARAM
 * @version  1.0
 */
ErrCode RamCalcExpectedFailures(float64 dSysMtbf, uint32 uYears, float64* pdExpected)
{
    ErrCode eResult;
    float64 dPeriodHours;

    if (pdExpected == NULL)
    {
        eResult = ERR_INVALID_PARAM;
    }
    else if (IsNearZero(dSysMtbf) || (dSysMtbf <= 0.0))
    {
        eResult     = ERR_INVALID_PARAM;
        *pdExpected = 0.0;
    }
    else if (uYears == 0U)
    {
        eResult     = ERR_INVALID_PARAM;
        *pdExpected = 0.0;
    }
    else
    {
        dPeriodHours = (float64)uYears * (float64)HOURS_PER_YEAR;

        /* EN 50128 A.19: Division by zero already guarded above */
        *pdExpected = dPeriodHours / dSysMtbf;
        eResult     = ERR_NONE;
    }

    return eResult;
}

/**
 * Calculate spare parts quantity using Poisson CDF.
 *
 * @author   DAEATI SW Team
 * @fn       ErrCode RamCalcSpareQty(float64 dExpected, float64 dTargetConf, uint32* puQty, float64* pdAchieved)
 * @param    dExpected,   [in]  Poisson mean (expected failures)
 * @param    dTargetConf, [in]  Target confidence level (0.5 ~ 0.9999)
 * @param    puQty,       [out] Required spare quantity
 * @param    pdAchieved,  [out] Achieved confidence level
 * @return   ERR_NONE, ERR_NO_CONVERGENCE, or ERR_INVALID_PARAM
 * @version  1.0
 */
ErrCode RamCalcSpareQty(float64 dExpected, float64 dTargetConf,
                         uint32* puQty, float64* pdAchieved)
{
    ErrCode eResult;
    uint32  uN;
    float64 dCdf;

    if ((puQty == NULL) || (pdAchieved == NULL))
    {
        eResult = ERR_INVALID_PARAM;
    }
    else if ((dTargetConf < MIN_CONFIDENCE) || (dTargetConf > MAX_CONFIDENCE))
    {
        eResult     = ERR_INVALID_PARAM;
        *puQty      = 0U;
        *pdAchieved = 0.0;
    }
    else
    {
        eResult     = ERR_NO_CONVERGENCE;
        *puQty      = 0U;
        *pdAchieved = 0.0;

        for (uN = 0U; uN <= MAX_SPARE_SEARCH; uN++)
        {
            dCdf = CalcPoissonCdf(dExpected, uN);

            if (dCdf >= dTargetConf)
            {
                *puQty      = uN;
                *pdAchieved = dCdf;
                eResult     = ERR_NONE;
                break;
            }
        }
    }

    return eResult;
}

/**
 * Run full RAM calculation for a single item.
 *
 * @author   DAEATI SW Team
 * @fn       ErrCode RamCalcItem(const RamItem* ptItem, RamResult* ptResult)
 * @param    ptItem,   [in]  Input RAM item data
 * @param    ptResult, [out] Calculation result
 * @return   ERR_NONE on success, first encountered ErrCode on failure
 * @version  1.0
 */
ErrCode RamCalcItem(const RamItem* ptItem, RamResult* ptResult)
{
    ErrCode eResult;

    if ((ptItem == NULL) || (ptResult == NULL))
    {
        eResult = ERR_INVALID_PARAM;
    }
    else
    {
        /* Step 1: Validate inputs */
        eResult = RamValidateItem(ptItem);

        if (eResult == ERR_NONE)
        {
            /* Step 2: Item MTBF */
            eResult = RamCalcMtbf(ptItem->dFailureRate, &ptResult->dMtbf);
        }

        if (eResult == ERR_NONE)
        {
            /* Step 3: System MTBF (series model) */
            eResult = RamCalcSystemMtbf(ptResult->dMtbf,
                                         ptItem->uQuantity,
                                         &ptResult->dSystemMtbf);
        }

        if (eResult == ERR_NONE)
        {
            /* Step 4: Availability */
            eResult = RamCalcAvailability(ptResult->dMtbf,
                                           ptItem->dMttr,
                                           &ptResult->dAvailability);
        }

        if (eResult == ERR_NONE)
        {
            /* Step 5: Expected failures in support period */
            eResult = RamCalcExpectedFailures(ptResult->dSystemMtbf,
                                               ptItem->uSupportYears,
                                               &ptResult->dExpectedFailures);
        }

        if (eResult == ERR_NONE)
        {
            /* Step 6: Spare quantity and achieved confidence */
            eResult = RamCalcSpareQty(ptResult->dExpectedFailures,
                                       ptItem->dTargetConfidence,
                                       &ptResult->uSpareQuantity,
                                       &ptResult->dAchievedConfidence);
        }

        ptResult->eStatus = eResult;
    }

    return eResult;
}

/**
 * Run full RAM calculation for all items in a session.
 *
 * @author   DAEATI SW Team
 * @fn       void RamCalcSession(RamSession* ptSession)
 * @param    ptSession, [in/out] Full analysis session
 * @return   none
 * @version  1.0
 */
void RamCalcSession(RamSession* ptSession)
{
    uint32 uIdx;

    if (ptSession == NULL)
    {
        return; /* Early guard — invalid session */
    }

    for (uIdx = 0U; uIdx < ptSession->uItemCount; uIdx++)
    {
        /* Override each item's target confidence with session-level value */
        ptSession->atItems[uIdx].dTargetConfidence = ptSession->dTargetConfidence;

        (void)RamCalcItem(&ptSession->atItems[uIdx],
                           &ptSession->atResults[uIdx]);
    }
}
