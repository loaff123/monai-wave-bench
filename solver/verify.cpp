#include "wave.hpp"

#include <iomanip>
#include <iostream>
#include <string>

using namespace tank;

namespace {

enum Case { Rest, Dam, Shore, Closed, Open, Empty };
constexpr const char* labels[] = {"rest", "dam", "shore", "closed", "open", "empty"};

struct Riemann {
    // Flat-bed jump at x=5. Left rarefaction, uniform star state, right shock.
    const double hl = 1., hr = 0.25, cl = std::sqrt(g * hl);
    double hm, um, cm, shock;

    Riemann() {
        double lo = hr, hi = hl;
        for (int n = 0; n < 60; n++) {
            hm = (lo + hi) / 2;
            um = 2 * (cl - std::sqrt(g * hm));
            const double jump = (hm - hr) * std::sqrt(g * .5 * (1 / hm + 1 / hr));
            if (um > jump) lo = hm;
            else hi = hm;
        }
        cm = std::sqrt(g * hm);
        shock = hm * um / (hm - hr);
    }
    double depth(double x, double t) const {
        const double xi = (x - 5) / t;
        if (xi <= -cl) return hl;
        if (xi < um - cm) {
            const double c = (2 * cl - xi) / 3;
            return c * c / g;
        }
        return xi < shock ? hm : hr;
    }
};

bool test(Case problem, int threads) {
    const int n = problem == Dam ? 400 : problem == Open ? 100 : 80;
    const int m = problem == Dam ? 8 : problem == Open ? 10 : 40;
    const double lx = problem == Dam ? 10 : problem == Open ? 2 : 4;
    const double ly = problem == Dam || problem == Open ? 0.2 : 2;
    const double end = problem == Dam ? .6 : problem == Open ? 1.3 : 2;
    const Forcing pulse{{{0, 0}, {.15, .02}, {.3, 0}, {end, 0}}};
    Tank a(n, m, lx, ly, .45, threads, problem == Open ? &pulse : nullptr, problem == Open);

    for (int k = 0; k < n*m; ++k) {
        const double x = ((k % n) + .5) * a.dx, y = ((k / n) + .5) * a.dy;
        switch (problem) {
            case Rest:   a.z[k] = -.5 + .12 * std::sin(5*x) * std::cos(3*y) + .2 * (x > 2); break;
            case Shore:
            case Closed: a.z[k] = .13 * (x - 2.95) + .02 * std::sin(6*y); break;
            case Open:   a.z[k] = -.5; break;
            case Empty:  a.z[k] = .1; break;
            case Dam:    a.z[k] = 0; break;
        }
        const double rx = x - 2.4, ry = y - .75;
        const double eta = problem == Closed ? .06 * std::exp(-25 * (rx*rx + ry*ry)) : 0;
        a.q[k].h = problem == Dam ? (x < 5 ? 1. : .25) : std::max(0., eta - a.z[k]);
    }
    a.start(end);
    const auto initial = a.q;
    double maxChange = 0., maxSpeed = 0., maxGain = 0.;
    long long transitions = 0;
    while (a.t < end) {
        a.step(end);
        maxGain = std::max(maxGain, a.stats.volume - a.initial);
        for (int k = 0; k < n*m; k++) {
            const auto& q = a.q[k];
            maxChange = std::max(maxChange, std::abs(q.h - initial[k].h));
            maxSpeed = std::max(maxSpeed, std::hypot(q.u(), q.v()));
            transitions += (q.h > dry) != (a.prev[k].h > dry);
            if (q.h <= dry && (q.hu != 0 || q.hv != 0)) throw std::runtime_error("Moving dry cell");
        }
    }

    const Riemann exact;
    double l1 = 0., l2 = 0., linf = 0.;
    for (int k = 0; k < n*m; ++k) {
        const double x = ((k % n) + .5) * a.dx;
        const double target = problem == Dam ? exact.depth(x, end) : initial[k].h;
        const double error = std::abs(a.q[k].h - target);
        l1 += error;
        l2 += error * error;
        linf = std::max(linf, error);
    }
    l1 /= n*m;
    l2 = std::sqrt(l2 / (n*m));

    const auto& s = a.stats;
    bool pass = s.nonfinite == 0 && s.clips == 0 && s.added == 0 && s.minH >= 0 && a.maxResidual <= 1e-10;
    switch (problem) {
        case Rest:
        case Empty:
        case Shore: pass &= maxChange <= 1e-11 && maxSpeed <= 1e-10 && transitions == 0; break;
        case Dam: pass &= l1 <= .015 && l2 <= .045 && linf <= .31; break;
        case Closed: pass &= std::abs(a.netIn) <= 1e-12 && maxChange > .01 && transitions > 0; break;
        case Open: pass &= a.leftIn > 5e-4 && a.rightOut > 5e-4 && maxGain > 5e-4; break;
    }
    std::cout << labels[problem] << ',' << threads << ',' << a.steps << ',' << maxChange << ','
              << maxSpeed << ',' << transitions << ',' << l1 << ',' << l2 << ',' << linf << ','
              << s.minH << ',' << s.nonfinite << ',' << a.initial << ',' << s.volume << ','
              << a.leftIn << ',' << a.rightOut << ',' << maxGain << ',' << a.netIn << ','
              << a.residual() << ',' << a.maxResidual << ',' << s.clips << ',' << s.added << ','
              << (pass ? "pass" : "fail") << '\n';
    return pass;
}

bool forcing_tests() {
    Forcing a{{{0., 0.}, {.03, .003}, {.17, -.011}, {2., 0.}}};
    a.check(2.);
    if (std::abs(a(.10) + .004) > 1e-15) return false;
    a.samples[2].t = .03;
    try { a.check(2.); }
    catch (const std::runtime_error&) { return true; }
    return false;
}

} // namespace

int main() try {
    omp_set_dynamic(0);
    if (!forcing_tests()) throw std::runtime_error("Forcing test failed");
    std::cout << std::setprecision(13)
              << "case,threads,steps,max_change_m,max_speed_m_s,wet_dry_transitions,"
              << "L1_m,L2_m,Linf_m,min_h_m,nonfinite,initial_m3,final_m3,left_in_m3,right_out_m3,"
              << "max_gain_m3,net_in_m3,imbalance_m3,max_abs_imbalance_m3,clips,added_m3,result\n";
    bool pass = true;
    for (int threads : {1, 4})
        for (auto problem : {Rest, Dam, Shore, Closed, Open, Empty})
            pass &= test(problem, threads);
    return pass ? 0 : 1;
} catch (const std::exception& ex) {
    std::cerr << ex.what() << '\n';
    return 1;
}
