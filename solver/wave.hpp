#pragma once

#include <algorithm>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <vector>
#include <omp.h>

namespace tank {

constexpr double g = 9.81;
constexpr double dry = 1e-6;
constexpr double inf = std::numeric_limits<double>::infinity();

struct State {
    double h{}, hu{}, hv{};
    double u() const { return h > dry ? hu / h : 0.0; }
    double v() const { return h > dry ? hv / h : 0.0; }
};

struct Forcing {
    struct Knot { double t, eta; };
    std::vector<Knot> samples;

    void check(double end) const {
        if (samples.size() < 2 || samples.front().t > 0 || samples.back().t < end - 1e-10)
            throw std::runtime_error("Forcing must span [0, duration]");
        double last = -inf;
        for (auto [t, eta] : samples) {
            if (!std::isfinite(t) || !std::isfinite(eta) || t <= last)
                throw std::runtime_error("Need finite, strictly increasing forcing");
            last = t;
        }
    }

    double operator()(double t) const {
        auto after = std::upper_bound(samples.begin(), samples.end(), t,
            [](double t, Knot k) { return t < k.t; });
        if (after == samples.end()) return samples.back().eta;
        if (after == samples.begin()) return after->eta;
        const auto& a = *(after - 1);
        return a.eta + (after->eta - a.eta) * ((t - a.t) / (after->t - a.t));
    }
};

// Quantities in local normal / tangential coordinates. The flux of the
// normal momentum includes a different bed-source term on each side.
struct Face { double mass, normalL, normalR, tangential; };
inline double pressure(double h) { return 0.5 * g * h * h; }

template<bool alongX>
inline Face flux(State left, State right, double zL, double zR, double& maxSpeed) {
    const double top = std::max(zL, zR);
    const double a = std::max(0., (left.h + zL) - top);
    const double b = std::max(0., (right.h + zR) - top);
    const double pL = pressure(left.h), pR = pressure(right.h);
    if (a == 0 && b == 0) return {0., pL, pR, 0.};

    const double u = alongX ? left.u() : left.v();
    const double v = alongX ? right.u() : right.v();
    const double ut = alongX ? left.v() : left.u();
    const double vt = alongX ? right.v() : right.u();
    const double ca = std::sqrt(g * a), cb = std::sqrt(g * b);
    // Bounds on positive and negative propagation speeds, with a
    // rarefaction-front estimate where a wet state meets vacuum.
    const double sp = std::max(0., b == 0 ? u + 2 * ca : a == 0 ? v + cb : std::max(u + ca, v + cb));
    const double sm = std::max(0., a == 0 ? 2 * cb - v : b == 0 ? ca - u : std::max(ca - u, cb - v));
    maxSpeed = std::max(maxSpeed, std::max(sp, sm));
    const double inv = 1. / (sp + sm);
    const double fa = a * u, fb = b * v;
    const double pa = pressure(a), pb = pressure(b);
    const double mass = (sp * fa + sm * fb - sp * sm * (b - a)) * inv;
    const double normal = (sp * (fa * u + pa) + sm * (fb * v + pb) - sp * sm * (fb - fa)) * inv;
    const double tangent = (sp * fa * ut + sm * fb * vt - sp * sm * (b * vt - a * ut)) * inv;
    return {mass, pL + (normal - pa), pR + (normal - pb), tangent};
}

inline State inlet(State inner, double z, double eta) {
    const double plus = 4 * std::sqrt(g * (eta - z)) - 2 * std::sqrt(g * -z);
    const double minus = inner.u() - 2 * std::sqrt(g * inner.h);
    const double c = std::max(0., 0.25 * (plus - minus));
    const double h = c * c / g;
    const double u = 0.5 * (plus + minus);
    return {h, h * u, u >= 0 ? 0 : h * inner.v()};
}

struct Stats {
    double volume{}, minH{inf}, added{};
    long long clips{}, nonfinite{};
    void include(const Stats& r) {
        volume += r.volume;
        minH = std::min(minH, r.minH);
        added += r.added;
        clips += r.clips;
        nonfinite += r.nonfinite;
    }
};

class Tank {
    std::vector<Face> fx, fy;
    std::vector<Stats> rows;
    struct Speeds { double x{}, y{}; };
    std::vector<Speeds> speeds;

    void faces(int j, double eta) {
        const int s = j * nx;
        const int f = j * (nx + 1);
        Speeds m{};
        if (j < ny) {
            auto left = q[s];
            if (incident) left = inlet(left, z[s], eta);
            else left.hu *= -1;
            fx[f] = flux<true>(left, q[s], z[s], z[s], m.x);
            for (int i = 1; i < nx; i++) {
                const int k = s + i;
                fx[f+i] = flux<true>(q[k-1], q[k], z[k-1], z[k], m.x);
            }
            const int k = s + nx - 1;
            auto right = q[k];
            if (!transmit) right.hu *= -1;
            fx[f+nx] = flux<true>(q[k], right, z[k], z[k], m.x);
        }
        if (j == 0 || j == ny) {
            for (int i = 0; i < nx; i++) {
                const int k = (j == 0 ? 0 : s - nx) + i;
                State a = q[k], b = q[k];
                if (j == 0) a.hv *= -1;
                else b.hv *= -1;
                fy[s+i] = flux<false>(a, b, z[k], z[k], m.y);
            }
        } else {
            for (int k = s; k < s + nx; k++)
                fy[k] = flux<false>(q[k-nx], q[k], z[k-nx], z[k], m.y);
        }
        speeds[j] = m;
    }

    void advance(int j, double ax, double ay) {
        Stats r{};
        for (int k = j * nx; k < (j + 1) * nx; k++) {
            const auto& l = fx[k+j];
            const auto& rgt = fx[k+j+1];
            const auto& d = fy[k];
            const auto& u = fy[k+nx];
            State a = q[k];
            a.h  -= ax * (rgt.mass - l.mass) + ay * (u.mass - d.mass);
            a.hu -= ax * (rgt.normalL - l.normalR) + ay * (u.tangential - d.tangential);
            a.hv -= ax * (rgt.tangential - l.tangential) + ay * (u.normalL - d.normalR);
            if (!std::isfinite(a.h) || !std::isfinite(a.hu) || !std::isfinite(a.hv)) ++r.nonfinite;
            if (a.h < 0) {
                ++r.clips;
                r.added += -a.h;
                a.h = 0;
            }
            if (a.h <= dry) a.hu = a.hv = 0.;
            r.minH = std::min(r.minH, a.h);
            r.volume += a.h;
            prev[k] = a;
        }
        rows[j] = r;
    }

public:
    const int nx, ny, threads;
    const double dx, dy, cfl;
    const Forcing* incident;
    const bool transmit;
    std::vector<double> z;
    std::vector<State> q, prev;
    double t{}, initial{}, leftIn{}, rightOut{}, netIn{}, maxResidual{};
    long long steps{};
    Stats stats;

    Tank(int n, int m, double lx, double ly, double courant, int workers,
         const Forcing* force = nullptr, bool out = false)
        : fx((n+1)*m), fy(n*(m+1)), rows(m), speeds(m+1), nx(n), ny(m),
          threads(workers), dx(lx/n), dy(ly/m), cfl(courant), incident(force),
          transmit(out), z(n*m), q(n*m), prev(n*m) {
        if (!(cfl > 0 && cfl <= 0.5)) throw std::runtime_error("Use 0 < CFL <= 0.5");
    }

    void start(double end) {
        if (incident) incident->check(end);
        for (int j = 0; j < ny; j++) {
            double depth = 0;
            for (int k = j * nx; k < (j + 1) * nx; k++) {
                if (!std::isfinite(z[k]) || !std::isfinite(q[k].h) || q[k].h < 0 ||
                    !std::isfinite(q[k].hu) || !std::isfinite(q[k].hv))
                    throw std::runtime_error("Invalid initial state");
                depth += q[k].h;
                stats.minH = std::min(stats.minH, q[k].h);
            }
            if (incident) {
                for (auto knot : incident->samples)
                    if (z[j*nx] >= -dry || knot.eta - z[j*nx] <= dry)
                        throw std::runtime_error("Incident boundary must be submerged");
            }
            stats.volume += depth;
        }
        initial = stats.volume = stats.volume * dx * dy;
    }

    double residual() const { return stats.volume - initial - netIn; }

    // Compute each face once, then update disjoint cells. Parallel loops
    // end with a barrier. Row summaries are combined in increasing y order.
    void step(double end) {
        const double eta = incident ? (*incident)(t) : 0.;
        if (threads == 1) {
            for (int j = 0; j <= ny; j++) faces(j, eta);
        } else {
            #pragma omp parallel for schedule(static) num_threads(threads)
            for (int j = 0; j <= ny; j++) faces(j, eta);
        }
        double sx = 0, sy = 0;
        for (auto m : speeds) {
            sx = std::max(sx, m.x);
            sy = std::max(sy, m.y);
        }
        const double rate = sx / dx + sy / dy;
        const double dt = rate > 0 ? std::min(cfl / rate, end - t) : end - t;
        if (!(dt > 0 && t + dt > t)) throw std::runtime_error("CFL step underflow");

        double left = 0, right = 0, sides = 0;
        for (int j = 0; j < ny; j++) {
            left += fx[j*(nx+1)].mass;
            right += fx[j*(nx+1)+nx].mass;
        }
        for (int i = 0; i < nx; i++) sides += fy[i].mass - fy[ny*nx+i].mass;
        leftIn += dt * dy * left;
        rightOut += dt * dy * right;
        netIn += dt * (dy * (left - right) + dx * sides);

        if (threads == 1) {
            for (int j = 0; j < ny; j++) advance(j, dt / dx, dt / dy);
        } else {
            #pragma omp parallel for schedule(static) num_threads(threads)
            for (int j = 0; j < ny; j++) advance(j, dt / dx, dt / dy);
        }
        Stats s;
        for (const auto& r : rows) s.include(r);
        s.volume *= dx * dy;
        s.added *= dx * dy;
        stats.volume = 0.;
        stats.include(s);
        if (stats.nonfinite) throw std::runtime_error("Non-finite state during update");
        maxResidual = std::max(maxResidual, std::abs(residual()));
        std::swap(prev, q);
        t += dt;
        ++steps;
    }
};

} // namespace tank
