/*
 * EIS Application Developed by DAEATI
 *
 * Copyright (c) 2025 DAEATI co.,ltd
 * All rights reserved.
 */

/**
 * RAM Analyzer calculation module interface.
 * Declares functions for MTBF, availability, and spare parts
 * calculation based on Poisson distribution.
 * Coding standard: RAMS-601-15-ST001 v3.6 (Manual Code, Section 8.1~8.3)
 *
 * @author   DAEATI SW Team
 * @version  $Revision: 1.0$
 * @see      RAMS-601-15-ST001-SW Coding Standard.docx
 */

#ifndef _RAM_CALC_H_
#define _RAM_CALC_H_

#include "ram_types.h"

/* ---------------------------------------------------------------------------
 * Function declarations
 * --------------------------------------------------------------------------- */

/**
 * Validate a single RAM item's input parameters.
 *
 * @fn       ErrCode RamValidateItem(const RamItem* ptItem)
 * @param    ptItem, [in] Pointer to RamItem to validate
 * @return   ERR_NONE if valid, otherwise the relevant ErrCode
 * @version  1.0
 */
ErrCode RamValidateItem(const RamItem* ptItem);

/**
 * Calculate MTBF from failure rate for a single item.
 *
 * @fn       ErrCode RamCalcMtbf(float64 dFailureRate, float64* pdMtbf)
 * @param    dFailureRate, [in]  Failure rate (failures/hour), must be > 0
 * @param    pdMtbf,       [out] Calculated MTBF (hours)
 * @return   ERR_NONE on success, ERR_INVALID_PARAM or ERR_DIVISION_BY_ZERO on failure
 * @version  1.0
 */
ErrCode RamCalcMtbf(float64 dFailureRate, float64* pdMtbf);

/**
 * Calculate system MTBF considering installed quantity.
 *
 * @fn       ErrCode RamCalcSystemMtbf(float64 dItemMtbf, uint32 uQuantity, float64* pdSysMtbf)
 * @param    dItemMtbf,   [in]  MTBF of a single item (hours)
 * @param    uQuantity,   [in]  Number of installed items (must be >= 1)
 * @param    pdSysMtbf,   [out] System MTBF (hours)
 * @return   ERR_NONE on success, ERR_INVALID_PARAM or ERR_DIVISION_BY_ZERO on failure
 * @version  1.0
 */
ErrCode RamCalcSystemMtbf(float64 dItemMtbf, uint32 uQuantity, float64* pdSysMtbf);

/**
 * Calculate availability from MTBF and MTTR.
 *
 * @fn       ErrCode RamCalcAvailability(float64 dMtbf, float64 dMttr, float64* pdAvail)
 * @param    dMtbf,   [in]  Mean Time Between Failures (hours)
 * @param    dMttr,   [in]  Mean Time To Repair (hours)
 * @param    pdAvail, [out] Availability in percent (0.0 ~ 100.0)
 * @return   ERR_NONE on success, ERR_INVALID_PARAM or ERR_DIVISION_BY_ZERO on failure
 * @version  1.0
 */
ErrCode RamCalcAvailability(float64 dMtbf, float64 dMttr, float64* pdAvail);

/**
 * Calculate expected number of failures in a support period.
 *
 * @fn       ErrCode RamCalcExpectedFailures(float64 dSysMtbf, uint32 uYears, float64* pdExpected)
 * @param    dSysMtbf,  [in]  System MTBF (hours)
 * @param    uYears,    [in]  Support period (years)
 * @param    pdExpected,[out] Expected number of failures
 * @return   ERR_NONE on success, ERR_INVALID_PARAM on failure
 * @version  1.0
 */
ErrCode RamCalcExpectedFailures(float64 dSysMtbf, uint32 uYears, float64* pdExpected);

/**
 * Calculate spare parts quantity using Poisson CDF.
 * Finds minimum n such that P(X <= n) >= target confidence.
 *
 * @fn       ErrCode RamCalcSpareQty(float64 dExpected, float64 dTargetConf, uint32* puQty, float64* pdAchieved)
 * @param    dExpected,    [in]  Expected number of failures (Poisson mean)
 * @param    dTargetConf,  [in]  Target confidence level (0.5 ~ 0.9999)
 * @param    puQty,        [out] Required spare parts quantity
 * @param    pdAchieved,   [out] Achieved confidence level
 * @return   ERR_NONE on success, ERR_NO_CONVERGENCE or ERR_INVALID_PARAM on failure
 * @version  1.0
 */
ErrCode RamCalcSpareQty(float64 dExpected, float64 dTargetConf,
                         uint32* puQty, float64* pdAchieved);

/**
 * Run full RAM calculation for a single item and fill result.
 *
 * @fn       ErrCode RamCalcItem(const RamItem* ptItem, RamResult* ptResult)
 * @param    ptItem,   [in]  Pointer to input RAM item data
 * @param    ptResult, [out] Pointer to result structure to fill
 * @return   ERR_NONE on success, relevant ErrCode on failure
 * @version  1.0
 */
ErrCode RamCalcItem(const RamItem* ptItem, RamResult* ptResult);

/**
 * Run full RAM calculation for all items in a session.
 *
 * @fn       void RamCalcSession(RamSession* ptSession)
 * @param    ptSession, [in/out] Pointer to full analysis session
 * @return   none
 * @version  1.0
 */
void RamCalcSession(RamSession* ptSession);

#endif /* _RAM_CALC_H_ */
