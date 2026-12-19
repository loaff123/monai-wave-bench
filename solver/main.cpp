#include "wave.hpp"

#include <array>
#include <bit>
#include <chrono>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>

using namespace tank;
using Clock = std::chrono::steady_clock;

static_assert(std::endian::native == std::endian::little && sizeof(double) == 8 && sizeof(float) == 4);
static_assert(std::numeric_limits<double>::is_iec559 && std::numeric_limits<float>::is_iec559);

namespace {

Forcing read_wave(const std::string& path) {
    std::ifstream src(path);
    if (!src) throw std::runtime_error("Missing wave file");
    Forcing wave;
    std::string line;
    while (std::getline(src, line)) {
        std::istringstream row(line);
        double t, eta;
        char comma, extra;
        if (!(row >> t >> comma >> eta) || comma != ',' || row >> extra)
            throw std::runtime_error("Expected t,eta with no header");
        wave.samples.push_back({t, eta});
    }
    return wave;
}

State at(const Tank& a, int k, double w) {
    const auto& p = a.prev[k];
    const auto& q = a.q[k];
    if (w == 1) return q;
    return {std::lerp(p.h, q.h, w), std::lerp(p.hu, q.hu, w), std::lerp(p.hv, q.hv, w)};
}

double gauge(const Tank& a, double y, double w) {
    const double x0 = 4.521 / a.dx - .5, y0 = y / a.dy - .5;
    const int i = int(std::floor(x0)), j = int(std::floor(y0));
    if (i < 0 || i+1 >= a.nx || j < 0 || j+1 >= a.ny)
        throw std::runtime_error("Gauge outside grid of cell centres");
    double sum = 0.;
    for (int dj = 0; dj <= 1; dj++) {
        for (int di = 0; di <= 1; di++) {
            const double weight = (di ? x0-i : 1-(x0-i)) * (dj ? y0-j : 1-(y0-j));
            if (weight == 0) continue;
            const int k = (j + dj) * a.nx + i + di;
            const double h = at(a, k, w).h;
            if (h <= dry) return std::numeric_limits<double>::quiet_NaN();
            sum += (h + a.z[k]) * weight;
        }
    }
    return sum;
}

void run(Tank& a, double end, const std::string& prefix) {
    std::ofstream gauges(prefix + ".csv"), diag(prefix + ".diag.csv");
    std::ofstream fields(prefix + ".bin", std::ios::binary);
    for (auto stream : {&gauges, &diag, &fields}) {
        stream->exceptions(std::ios::failbit | std::ios::badbit);
        *stream << std::setprecision(17);
    }
    diag << "step,t,volume_m3,net_in_m3,imbalance_m3,clips,added_m3,min_h_m,nonfinite,solve_s\n";
    gauges << "t,ch5,ch7,ch9\n";
    const int size = a.nx * a.ny;
    std::vector<float> buffer(3 * size);
    double seconds = 0., previous = 0.;
    int sample = 0;
    while (true) {
        const auto& s = a.stats;
        diag << a.steps << ',' << a.t << ',' << s.volume << ',' << a.netIn << ',' << a.residual()
             << ',' << s.clips << ',' << s.added << ',' << s.minH << ',' << s.nonfinite << ',' << seconds << '\n';
        while (sample / 20. <= a.t + 1e-12) {
            const double ts = sample / 20.;
            const double w = sample ? std::clamp((ts - previous) / (a.t - previous), 0., 1.) : 1.;
            gauges << ts;
            for (double y : {1.196, 1.696, 2.196}) gauges << ',' << gauge(a, y, w);
            gauges << '\n';
            if (sample % 2 == 0) {
                for (int k = 0; k < size; k++) {
                    const auto q = at(a, k, w);
                    buffer[k] = float(q.h);
                    buffer[k + size] = float(q.u());
                    buffer[k + 2 * size] = float(q.v());
                }
                fields.write(reinterpret_cast<const char*>(buffer.data()), 3 * size * sizeof(float));
            }
            ++sample;
        }
        if (a.t >= end) break;
        previous = a.t;
        const auto start = Clock::now();
        a.step(end);
        seconds += std::chrono::duration<double>(Clock::now() - start).count();
    }
    fields.close();
    diag.close();
    gauges.close();
    std::cout << "threads=" << a.threads << " steps=" << a.steps << " solve_s=" << seconds
              << " sim_s_per_s=" << end / seconds << " max_abs_imbalance_m3=" << a.maxResidual
              << " clips=" << a.stats.clips << '\n';
}

} // namespace

int main(int argc, char** argv) try {
    if (argc != 11)
        throw std::runtime_error("Usage: wave nx ny Lx Ly duration CFL threads bedfile forcingfile outputprefix");
    const int nx = std::stoi(argv[1]), ny = std::stoi(argv[2]), threads = std::stoi(argv[7]);
    const double lx = std::stod(argv[3]), ly = std::stod(argv[4]);
    const double end = std::stod(argv[5]), cfl = std::stod(argv[6]);
    if (nx < 2 || ny < 2 || nx > 8192 || ny > 8192 || threads < 1 || threads > 256 ||
        !(lx > 0 && ly > 0 && end > 0 && end < 1e6 && std::isfinite(lx + ly)))
        throw std::runtime_error("Invalid domain, duration or thread count");
    omp_set_dynamic(0);
    int actual = 1;
    if (threads > 1) {
        #pragma omp parallel num_threads(threads)
        {
            #pragma omp single
            actual = omp_get_num_threads();
        }
    }
    if (actual != threads) throw std::runtime_error("Requested OpenMP team unavailable");

    const auto wave = read_wave(argv[9]);
    Tank a(nx, ny, lx, ly, cfl, actual, &wave);
    std::ifstream bed(argv[8], std::ios::binary);
    if (!bed.read(reinterpret_cast<char*>(a.z.data()), nx * ny * sizeof(double)) || bed.peek() != EOF)
        throw std::runtime_error("Expected nx * ny float64 bed samples");
    for (int k = 0; k < nx*ny; k++)
        a.q[k].h = std::max(0., -a.z[k]);
    a.start(end);
    run(a, end, argv[10]);
    return 0;
} catch (const std::exception& ex) {
    std::cerr << ex.what() << '\n';
    return 1;
}
