"""
RAM Analyzer - Python simulation to verify C code logic
DAEATI Co., Ltd. / RAMS-601-15-ST001 v3.6
"""
import math

HOURS_PER_YEAR   = 8760
MAX_SPARE_SEARCH = 200
EPSILON          = 1e-15


def is_near_zero(val):
    return abs(val) < EPSILON


def calc_poisson_cdf(mu, n):
    if is_near_zero(mu) or mu < 0:
        return 1.0
    log_mu   = math.log(mu)
    log_prob = -mu
    cdf      = math.exp(log_prob)
    for k in range(1, n + 1):
        log_prob += log_mu - math.log(k)
        if log_prob < -700:
            break
        cdf += math.exp(log_prob)
        if cdf >= 1.0:
            cdf = 1.0
            break
    return cdf


def ram_calc_item(name, quantity, failure_rate, mttr, support_years, target_conf):
    mtbf        = 1.0 / failure_rate
    sys_mtbf    = mtbf / quantity
    avail       = (mtbf / (mtbf + mttr)) * 100.0
    expected    = (support_years * HOURS_PER_YEAR) / sys_mtbf
    spare       = 0
    achieved    = 0.0
    for n in range(MAX_SPARE_SEARCH + 1):
        cdf = calc_poisson_cdf(expected, n)
        if cdf >= target_conf:
            spare    = n
            achieved = cdf
            break
    return mtbf, sys_mtbf, avail, expected, spare, achieved


def main():
    SEPARATOR = "=" * 62
    DASH      = "-" * 62

    items = [
        ("ATP Computer",              2, 5.0e-6,  4.0, 10, 0.95),
        ("Traction Motor Controller", 4, 1.2e-5,  8.0, 10, 0.95),
        ("Door Control Unit",         8, 3.5e-6,  2.0, 10, 0.95),
    ]

    print(f"\n{SEPARATOR}")
    print("  RAM Analyzer v1.0  (T1 Support Tool)")
    print("  DAEATI Co., Ltd.")
    print("  Coding Standard: RAMS-601-15-ST001 v3.6")
    print(f"{SEPARATOR}\n")

    total_spare = 0
    for idx, (name, qty, fr, mttr, yrs, conf) in enumerate(items):
        mtbf, sys_mtbf, avail, expected, spare, achieved = ram_calc_item(
            name, qty, fr, mttr, yrs, conf
        )
        total_spare += spare
        print(f"[Item {idx+1}] {name}")
        print(DASH)
        print(f"  Quantity          : {qty} ea")
        print(f"  Failure Rate (λ)  : {fr:.4E} /hr")
        print(f"  MTTR              : {mttr:.1f} hr")
        print(f"  ----")
        print(f"  MTBF (item)       : {mtbf:,.1f} hr")
        print(f"  MTBF (system)     : {sys_mtbf:,.1f} hr")
        print(f"  Availability      : {avail:.4f} %")
        print(f"  ----")
        print(f"  Support Years     : {yrs} yr")
        print(f"  Target Confidence : {conf*100:.2f} %")
        print(f"  Expected Failures : {expected:.4f}")
        print(f"  Spare Quantity    : {spare} ea")
        print(f"  Achieved Conf.    : {achieved*100:.4f} %\n")

    print(SEPARATOR)
    print("  SUMMARY")
    print(DASH)
    print(f"  Total Items       : {len(items)}")
    print(f"  Error Items       : 0")
    print(f"  Total Spare Parts : {total_spare} ea")
    print(f"  Target Confidence : 95.00 %")
    print(f"{SEPARATOR}\n")


if __name__ == "__main__":
    main()
