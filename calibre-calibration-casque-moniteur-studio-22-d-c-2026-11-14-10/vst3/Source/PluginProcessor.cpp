#include "PluginProcessor.h"
#include "PluginEditor.h"
#include <algorithm>
#include <cmath>

namespace {
constexpr double kPi = 3.14159265358979323846;

int filterStringToInt(const juce::String& t) {
    const auto u = t.toLowerCase();
    if (u == "lowshelf" || u == "lsc" || u == "ls" || u == "lsq") return 1;
    if (u == "highshelf" || u == "hsc" || u == "hs" || u == "hsq") return 2;
    if (u == "highpass" || u == "hp" || u == "hpq" || u == "hpf") return 3;
    if (u == "lowpass" || u == "lp" || u == "lpq" || u == "lpf") return 4;
    if (u == "notch" || u == "no") return 5;
    return 0;
}

juce::String filterIntToString(int t) {
    switch (t) {
        case 1: return "lowshelf";
        case 2: return "highshelf";
        case 3: return "highpass";
        case 4: return "lowpass";
        case 5: return "notch";
        default: return "peaking";
    }
}

float targetPresetGainAt(int presetIdx, float freq) {
    // Matches TARGET_PRESET_POINTS in src/utils/dsp.ts
    static const std::array<float, 7> freqs { 32.0f, 100.0f, 300.0f, 1000.0f, 3000.0f, 8000.0f, 16000.0f };
    static const std::array<std::array<float, 7>, 4> curves {{
        { 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f },        // linear
        { 2.8f, 1.8f, 0.2f, 0.0f, -0.6f, -1.4f, -2.2f },     // harman
        { 2.0f, 1.4f, 0.6f, 0.0f, -0.8f, -1.8f, -3.0f },     // bk_room
        { 0.8f, 0.5f, 0.2f, 0.0f, -0.5f, -1.0f, -1.6f }      // mastering_soft
    }};
    const int idx = juce::jlimit(0, 3, presetIdx);
    const auto& g = curves[static_cast<size_t>(idx)];
    const float lf = std::log10(std::max(10.0f, freq));
    if (lf <= std::log10(freqs.front())) return g.front();
    if (lf >= std::log10(freqs.back())) return g.back();
    for (size_t i = 0; i < freqs.size() - 1; ++i) {
        const float f0 = std::log10(freqs[i]);
        const float f1 = std::log10(freqs[i + 1]);
        if (lf >= f0 && lf <= f1) {
            const float t = (lf - f0) / std::max(1e-6f, f1 - f0);
            const float mu = (1.0f - std::cos(t * static_cast<float>(kPi))) * 0.5f;
            return g[i] * (1.0f - mu) + g[i + 1] * mu;
        }
    }
    return 0.0f;
}
} // namespace

CalibreAudioProcessor::CalibreAudioProcessor()
    : AudioProcessor(BusesProperties()
                         .withInput("Input", juce::AudioChannelSet::stereo(), true)
                         .withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      apvts(*this, nullptr, "PARAMETERS", createParameterLayout()) {
    initBuiltinProfiles();
    loadCustomProfilesFromDisk();
    selectProfileById("beyer-dt770-250");
}

void CalibreAudioProcessor::initBuiltinProfiles() {
    allProfiles.clear();
    const auto& builtins = getBuiltinProfiles();
    allProfiles.reserve(builtins.size());
    for (const auto& bp : builtins) {
        CalibreProfile p;
        p.id = juce::String::fromUTF8(bp.id);
        p.brand = juce::String::fromUTF8(bp.brand);
        p.model = juce::String::fromUTF8(bp.model);
        p.category = juce::String::fromUTF8(bp.category);
        p.subtype = juce::String::fromUTF8(bp.subtype);
        p.isCustom = false;
        for (const auto& bb : bp.bands) {
            p.bands.push_back({ bb.enabled, bb.type, bb.freq, bb.gainDb, bb.q });
        }
        allProfiles.push_back(std::move(p));
    }
}

juce::File CalibreAudioProcessor::getUserProfilesFile() {
    auto dir = juce::File::getSpecialLocation(juce::File::userApplicationDataDirectory)
                   .getChildFile("Calibre Audio")
                   .getChildFile("Profiles");
    dir.createDirectory();
    return dir.getChildFile("custom_profiles.json");
}

void CalibreAudioProcessor::loadCustomProfilesFromDisk() {
    const auto file = getUserProfilesFile();
    if (file.existsAsFile()) {
        loadCalibreJsonPack(file.loadFileAsString());
    }
}

bool CalibreAudioProcessor::saveCustomProfilesToDisk() {
    juce::Array<juce::var> customArr;
    for (const auto& p : allProfiles) {
        if (!p.isCustom) continue;
        auto* obj = new juce::DynamicObject();
        obj->setProperty("id", p.id);
        obj->setProperty("brand", p.brand);
        obj->setProperty("model", p.model);
        obj->setProperty("category", p.category);
        obj->setProperty("subtype", p.subtype);
        juce::Array<juce::var> bandsArr;
        for (const auto& b : p.bands) {
            auto* bObj = new juce::DynamicObject();
            bObj->setProperty("enabled", b.enabled);
            bObj->setProperty("type", filterIntToString(b.type));
            bObj->setProperty("freq", b.freq);
            bObj->setProperty("gain", b.gainDb);
            bObj->setProperty("q", b.q);
            bandsArr.add(juce::var(bObj));
        }
        obj->setProperty("bands", bandsArr);
        customArr.add(juce::var(obj));
    }

    auto* root = new juce::DynamicObject();
    root->setProperty("format", "calibre-full-pack");
    root->setProperty("version", 1);
    root->setProperty("customProfiles", customArr);
    return getUserProfilesFile().replaceWithText(juce::JSON::toString(juce::var(root), false));
}

juce::AudioProcessorValueTreeState::ParameterLayout CalibreAudioProcessor::createParameterLayout() {
    std::vector<std::unique_ptr<juce::RangedAudioParameter>> params;
    params.push_back(std::make_unique<juce::AudioParameterBool>("bypass", "Bypass A/B", false));
    params.push_back(std::make_unique<juce::AudioParameterChoice>("phaseMode", "Phase", juce::StringArray { "Zéro latence (IIR)", "Phase linéaire (FIR)" }, 0));
    params.push_back(std::make_unique<juce::AudioParameterChoice>("targetPreset", "Courbe cible", juce::StringArray { "Linéaire (0 dB)", "Harman Studio", "B&K Pièce", "Mastering doux" }, 0));
    params.push_back(std::make_unique<juce::AudioParameterFloat>("drywet", "Intensité (%)", 0.0f, 100.0f, 100.0f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>("tilt", "Pente Tilt (dB/oct)", -3.0f, 3.0f, 0.0f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>("bassTrim", "Trim Grave (dB)", -6.0f, 6.0f, 0.0f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>("trebleTrim", "Trim Aigu (dB)", -6.0f, 6.0f, 0.0f));
    params.push_back(std::make_unique<juce::AudioParameterBool>("autoHeadroom", "Préampli Auto", true));
    params.push_back(std::make_unique<juce::AudioParameterFloat>("manualPreamp", "Préampli (dB)", -20.0f, 6.0f, -4.0f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>("crossfeed", "Crossfeed (%)", 0.0f, 100.0f, 0.0f));
    params.push_back(std::make_unique<juce::AudioParameterChoice>("simulation", "Simulation", juce::StringArray { "Linéaire", "Mixcube", "Smartphone", "Voiture", "Club / PA", "Hi-Fi", "Laptop" }, 0));
    params.push_back(std::make_unique<juce::AudioParameterChoice>("channelMode", "Canaux", juce::StringArray { "Stéréo", "Mono", "Mid", "Side", "Gauche", "Droite" }, 0));
    params.push_back(std::make_unique<juce::AudioParameterFloat>("balance", "Balance L/R", -1.0f, 1.0f, 0.0f));
    params.push_back(std::make_unique<juce::AudioParameterBool>("swapLR", "Inverser L/R", false));
    params.push_back(std::make_unique<juce::AudioParameterBool>("polarity", "Polarité Ø", false));
    params.push_back(std::make_unique<juce::AudioParameterBool>("dim", "Dim (-18 dB)", false));
    params.push_back(std::make_unique<juce::AudioParameterBool>("mute", "Mute", false));
    params.push_back(std::make_unique<juce::AudioParameterFloat>("outgain", "Sortie (dB)", -24.0f, 6.0f, 0.0f));
    return { params.begin(), params.end() };
}

bool CalibreAudioProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const {
    return layouts.getMainOutputChannelSet() == juce::AudioChannelSet::stereo()
        && layouts.getMainInputChannelSet() == juce::AudioChannelSet::stereo();
}

void CalibreAudioProcessor::prepareToPlay(double sampleRate, int samplesPerBlock) {
    currentSampleRate = sampleRate;
    juce::dsp::ProcessSpec spec { sampleRate, static_cast<juce::uint32>(samplesPerBlock), 1 };
    for (int i = 0; i < kMaxBands; ++i) {
        filtersL[i].prepare(spec);
        filtersR[i].prepare(spec);
        filtersL[i].reset();
        filtersR[i].reset();
    }
    for (int i = 0; i < kTargetBands; ++i) {
        targetFiltersL[i].prepare(spec);
        targetFiltersR[i].prepare(spec);
        targetFiltersL[i].reset();
        targetFiltersR[i].reset();
    }
    for (int i = 0; i < kMaxSimBands; ++i) {
        simFiltersL[i].prepare(spec);
        simFiltersR[i].prepare(spec);
        simFiltersL[i].reset();
        simFiltersR[i].reset();
    }

    juce::dsp::ProcessSpec stereoSpec { sampleRate, static_cast<juce::uint32>(samplesPerBlock), 2 };
    firConvolver.prepare(stereoSpec);
    firConvolver.reset();

    // Crossfeed 0.28 ms delay + 720 Hz LPF
    cfDelaySamples = std::max(1, static_cast<int>(sampleRate * 0.00028));
    crossfeedDelayL.assign(static_cast<size_t>(cfDelaySamples + 4), 0.0f);
    crossfeedDelayR.assign(static_cast<size_t>(cfDelaySamples + 4), 0.0f);
    cfWriteIdx = 0;
    cfFilterL.prepare(spec);
    cfFilterR.prepare(spec);
    auto cfCoeffs = Coeffs::makeLowPass(sampleRate, 720.0f, 0.707f);
    *cfFilterL.coefficients = *cfCoeffs;
    *cfFilterR.coefficients = *cfCoeffs;

    dspDirty.store(true);
}

void CalibreAudioProcessor::releaseResources() {}

void CalibreAudioProcessor::selectProfileByIndex(int index) {
    if (allProfiles.empty()) return;
    const int safeIdx = juce::jlimit(0, static_cast<int>(allProfiles.size()) - 1, index);
    {
        const juce::ScopedLock sl(bandLock);
        activeProfileIndex = safeIdx;
        const auto& p = allProfiles[static_cast<size_t>(safeIdx)];
        activeProfileId = p.id;
        activeProfileLabel = p.brand + " — " + p.model;
        activeBands = p.bands;
    }
    dspDirty.store(true);
}

void CalibreAudioProcessor::selectProfileById(const juce::String& id) {
    for (size_t i = 0; i < allProfiles.size(); ++i) {
        if (allProfiles[i].id == id) {
            selectProfileByIndex(static_cast<int>(i));
            return;
        }
    }
    if (!allProfiles.empty()) {
        selectProfileByIndex(0);
    }
}

CalibreProfile CalibreAudioProcessor::getActiveProfileSnapshot() const {
    const juce::ScopedLock sl(bandLock);
    if (activeProfileIndex >= 0 && activeProfileIndex < static_cast<int>(allProfiles.size())) {
        return allProfiles[static_cast<size_t>(activeProfileIndex)];
    }
    return {};
}

juce::String CalibreAudioProcessor::getActiveProfileName() const {
    const juce::ScopedLock sl(bandLock);
    return activeProfileLabel;
}

int CalibreAudioProcessor::getActiveBandCount() const {
    const juce::ScopedLock sl(bandLock);
    return static_cast<int>(activeBands.size());
}

float CalibreAudioProcessor::evalBiquadMagDb(int type, float fc, float gainDb, float q, float freq, double sr) {
    const float f0 = juce::jlimit(10.0f, static_cast<float>(sr * 0.49), fc);
    const float safeQ = juce::jlimit(0.1f, 24.0f, q);
    const double A = std::pow(10.0, static_cast<double>(gainDb) / 40.0);
    const double w0 = (2.0 * kPi * f0) / sr;
    const double cosw0 = std::cos(w0);
    const double sinw0 = std::sin(w0);
    const double alpha = sinw0 / (2.0 * safeQ);

    double b0 = 1.0, b1 = 0.0, b2 = 0.0, a0 = 1.0, a1 = 0.0, a2 = 0.0;
    switch (type) {
        case 0: // peaking
            b0 = 1.0 + alpha * A; b1 = -2.0 * cosw0; b2 = 1.0 - alpha * A;
            a0 = 1.0 + alpha / A; a1 = -2.0 * cosw0; a2 = 1.0 - alpha / A;
            break;
        case 1: { // lowshelf
            const double sq = 2.0 * std::sqrt(A) * alpha;
            b0 = A * (A + 1.0 - (A - 1.0) * cosw0 + sq);
            b1 = 2.0 * A * (A - 1.0 - (A + 1.0) * cosw0);
            b2 = A * (A + 1.0 - (A - 1.0) * cosw0 - sq);
            a0 = A + 1.0 + (A - 1.0) * cosw0 + sq;
            a1 = -2.0 * (A - 1.0 + (A + 1.0) * cosw0);
            a2 = A + 1.0 + (A - 1.0) * cosw0 - sq;
            break;
        }
        case 2: { // highshelf
            const double sq = 2.0 * std::sqrt(A) * alpha;
            b0 = A * (A + 1.0 + (A - 1.0) * cosw0 + sq);
            b1 = -2.0 * A * (A - 1.0 + (A + 1.0) * cosw0);
            b2 = A * (A + 1.0 + (A - 1.0) * cosw0 - sq);
            a0 = A + 1.0 - (A - 1.0) * cosw0 + sq;
            a1 = 2.0 * (A - 1.0 - (A + 1.0) * cosw0);
            a2 = A + 1.0 - (A - 1.0) * cosw0 - sq;
            break;
        }
        case 3: // highpass
            b0 = (1.0 + cosw0) * 0.5; b1 = -(1.0 + cosw0); b2 = (1.0 + cosw0) * 0.5;
            a0 = 1.0 + alpha; a1 = -2.0 * cosw0; a2 = 1.0 - alpha;
            break;
        case 4: // lowpass
            b0 = (1.0 - cosw0) * 0.5; b1 = 1.0 - cosw0; b2 = (1.0 - cosw0) * 0.5;
            a0 = 1.0 + alpha; a1 = -2.0 * cosw0; a2 = 1.0 - alpha;
            break;
        case 5: // notch
            b0 = 1.0; b1 = -2.0 * cosw0; b2 = 1.0;
            a0 = 1.0 + alpha; a1 = -2.0 * cosw0; a2 = 1.0 - alpha;
            break;
        default: break;
    }

    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
    const double w = (2.0 * kPi * freq) / sr;
    const double c1 = std::cos(w), s1 = std::sin(w);
    const double c2 = std::cos(2.0 * w), s2 = std::sin(2.0 * w);
    const double numRe = b0 + b1 * c1 + b2 * c2;
    const double numIm = -(b1 * s1 + b2 * s2);
    const double denRe = 1.0 + a1 * c1 + a2 * c2;
    const double denIm = -(a1 * s1 + a2 * s2);
    const double denMag2 = std::max(1e-18, denRe * denRe + denIm * denIm);
    const double re = (numRe * denRe + numIm * denIm) / denMag2;
    const double im = (numIm * denRe - numRe * denIm) / denMag2;
    return static_cast<float>(20.0 * std::log10(std::max(1e-6, std::sqrt(re * re + im * im))));
}

float CalibreAudioProcessor::evaluateTargetDb(float freq) const {
    const int preset = static_cast<int>(apvts.getRawParameterValue("targetPreset")->load());
    const float tilt = apvts.getRawParameterValue("tilt")->load();
    const float bass = apvts.getRawParameterValue("bassTrim")->load();
    const float treble = apvts.getRawParameterValue("trebleTrim")->load();

    float gain = targetPresetGainAt(preset, freq);
    if (std::abs(tilt) > 0.001f) {
        gain += tilt * std::log2(std::max(10.0f, freq) / 1000.0f) * 0.5f;
    }
    if (std::abs(bass) > 0.01f) {
        gain += evalBiquadMagDb(1, 110.0f, bass, 0.707f, freq, currentSampleRate);
    }
    if (std::abs(treble) > 0.01f) {
        gain += evalBiquadMagDb(2, 6500.0f, treble, 0.707f, freq, currentSampleRate);
    }
    return gain;
}

float CalibreAudioProcessor::evaluateRawDb(float freq) const {
    const juce::ScopedLock sl(bandLock);
    float eq = 0.0f;
    for (const auto& b : activeBands) {
        if (!b.enabled) continue;
        eq += evalBiquadMagDb(b.type, b.freq, b.gainDb, b.q, freq, currentSampleRate);
    }
    return -eq;
}

float CalibreAudioProcessor::evaluateCorrectionDb(float freq) const {
    const float mix = apvts.getRawParameterValue("drywet")->load() / 100.0f;
    float mag = 0.0f;
    {
        const juce::ScopedLock sl(bandLock);
        for (const auto& b : activeBands) {
            if (!b.enabled) continue;
            const bool isGain = (b.type <= 2);
            const float g = isGain ? b.gainDb * mix : 0.0f;
            mag += evalBiquadMagDb(b.type, b.freq, g, b.q, freq, currentSampleRate);
        }
    }
    return mag + evaluateTargetDb(freq);
}

float CalibreAudioProcessor::computeSafeHeadroomInternal(
    const std::vector<CalibreBand>& bList, float mix, int targetIdx, float tilt, float bass, float treble) const {
    float maxBoost = 0.0f;
    constexpr int numPts = 120;
    const float logMin = std::log10(20.0f);
    const float logMax = std::log10(20000.0f);
    for (int i = 0; i < numPts; ++i) {
        const float f = std::pow(10.0f, logMin + (static_cast<float>(i) / (numPts - 1)) * (logMax - logMin));
        float mag = targetPresetGainAt(targetIdx, f);
        if (std::abs(tilt) > 0.001f) mag += tilt * std::log2(std::max(10.0f, f) / 1000.0f) * 0.5f;
        if (std::abs(bass) > 0.01f) mag += evalBiquadMagDb(1, 110.0f, bass, 0.707f, f, currentSampleRate);
        if (std::abs(treble) > 0.01f) mag += evalBiquadMagDb(2, 6500.0f, treble, 0.707f, f, currentSampleRate);
        for (const auto& b : bList) {
            if (!b.enabled) continue;
            const bool isGain = (b.type <= 2);
            mag += evalBiquadMagDb(b.type, b.freq, isGain ? b.gainDb * mix : 0.0f, b.q, f, currentSampleRate);
        }
        maxBoost = std::max(maxBoost, mag);
    }
    return maxBoost <= 0.1f ? 0.0f : -std::min(20.0f, std::round((maxBoost + 0.3f) * 10.0f) / 10.0f);
}

void CalibreAudioProcessor::radix2Fft(std::vector<double>& re, std::vector<double>& im, bool inverse) {
    const size_t n = re.size();
    for (size_t i = 1, j = 0; i < n; ++i) {
        size_t bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { std::swap(re[i], re[j]); std::swap(im[i], im[j]); }
    }
    for (size_t len = 2; len <= n; len <<= 1) {
        const double ang = ((inverse ? 2.0 : -2.0) * kPi) / static_cast<double>(len);
        const double wlenRe = std::cos(ang), wlenIm = std::sin(ang);
        for (size_t i = 0; i < n; i += len) {
            double wRe = 1.0, wIm = 0.0;
            for (size_t j = 0; j < len / 2; ++j) {
                const double uRe = re[i + j], uIm = im[i + j];
                const double vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
                const double vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;
                re[i + j] = uRe + vRe; im[i + j] = uIm + vIm;
                re[i + j + len / 2] = uRe - vRe; im[i + j + len / 2] = uIm - vIm;
                const double nw = wRe * wlenRe - wIm * wlenIm;
                wIm = wRe * wlenIm + wIm * wlenRe;
                wRe = nw;
            }
        }
    }
    if (inverse) {
        for (size_t i = 0; i < n; ++i) { re[i] /= static_cast<double>(n); im[i] /= static_cast<double>(n); }
    }
}

void CalibreAudioProcessor::rebuildLinearPhaseFirKernel() {
    constexpr int fftSize = 2048;
    constexpr int half = fftSize / 2;
    constexpr int numTaps = 1025;
    std::vector<double> re(fftSize, 0.0), im(fftSize, 0.0);

    for (int k = 0; k <= half; ++k) {
        const float freq = std::max(20.0f, static_cast<float>((k * currentSampleRate) / fftSize));
        const float db = juce::jlimit(-24.0f, 24.0f, evaluateCorrectionDb(freq));
        const double lin = std::pow(10.0, static_cast<double>(db) / 20.0);
        re[static_cast<size_t>(k)] = lin;
        if (k > 0 && k < half) re[static_cast<size_t>(fftSize - k)] = lin;
    }
    radix2Fft(re, im, true);

    juce::AudioBuffer<float> irBuf(2, numTaps);
    const int center = (numTaps - 1) / 2;
    const float headroomLin = juce::Decibels::decibelsToGain(computedHeadroomDb.load());

    for (int n = 0; n < numTaps; ++n) {
        const int idx = (n - center + fftSize) % fftSize;
        const double x = static_cast<double>(n) / static_cast<double>(numTaps - 1);
        const double w = 0.35875 - 0.48829 * std::cos(2.0 * kPi * x)
                       + 0.14128 * std::cos(4.0 * kPi * x)
                       - 0.01168 * std::cos(6.0 * kPi * x);
        const float sample = static_cast<float>(re[static_cast<size_t>(idx)] * w) * headroomLin;
        irBuf.setSample(0, n, sample);
        irBuf.setSample(1, n, sample);
    }

    firConvolver.loadImpulseResponse(std::move(irBuf),
                                     currentSampleRate,
                                     juce::dsp::Convolution::Stereo::yes,
                                     juce::dsp::Convolution::Trim::no,
                                     juce::dsp::Convolution::Normalise::no);
}

void CalibreAudioProcessor::updateDspCoefficients() {
    const float mix = apvts.getRawParameterValue("drywet")->load() / 100.0f;
    const int targetPreset = static_cast<int>(apvts.getRawParameterValue("targetPreset")->load());
    const float tilt = apvts.getRawParameterValue("tilt")->load();
    const float bass = apvts.getRawParameterValue("bassTrim")->load();
    const float treble = apvts.getRawParameterValue("trebleTrim")->load();
    const int simIdx = juce::jlimit(0, static_cast<int>(getBuiltinSimulations().size()) - 1,
                                    static_cast<int>(apvts.getRawParameterValue("simulation")->load()));
    const int phaseMode = static_cast<int>(apvts.getRawParameterValue("phaseMode")->load());

    std::vector<CalibreBand> bandsCopy;
    {
        const juce::ScopedLock sl(bandLock);
        bandsCopy = activeBands;
    }

    computedHeadroomDb.store(computeSafeHeadroomInternal(bandsCopy, mix, targetPreset, tilt, bass, treble));

    auto makeCoeffs = [this](int type, float fc, float gainDb, float q) -> Coeffs::Ptr {
        const float safeFc = juce::jlimit(20.0f, static_cast<float>(currentSampleRate * 0.45), fc);
        const float safeQ = juce::jlimit(0.2f, 18.0f, q);
        const float g = juce::Decibels::decibelsToGain(gainDb);
        switch (type) {
            case 1: return Coeffs::makeLowShelf(currentSampleRate, safeFc, safeQ, g);
            case 2: return Coeffs::makeHighShelf(currentSampleRate, safeFc, safeQ, g);
            case 3: return Coeffs::makeHighPass(currentSampleRate, safeFc, safeQ);
            case 4: return Coeffs::makeLowPass(currentSampleRate, safeFc, safeQ);
            case 5: return Coeffs::makeNotch(currentSampleRate, safeFc, safeQ);
            default: return Coeffs::makePeakFilter(currentSampleRate, safeFc, safeQ, g);
        }
    };

    for (int i = 0; i < kMaxBands; ++i) {
        Coeffs::Ptr c;
        if (i < static_cast<int>(bandsCopy.size()) && bandsCopy[static_cast<size_t>(i)].enabled) {
            const auto& b = bandsCopy[static_cast<size_t>(i)];
            c = makeCoeffs(b.type, b.freq, (b.type <= 2) ? b.gainDb * mix : 0.0f, b.q);
        } else {
            c = Coeffs::makeAllPass(currentSampleRate, 1000.0f);
        }
        *filtersL[static_cast<size_t>(i)].coefficients = *c;
        *filtersR[static_cast<size_t>(i)].coefficients = *c;
    }

    // Target filters (bass trim, tilt low/high, presence target, treble trim)
    auto t0 = makeCoeffs(1, 110.0f, bass + targetPresetGainAt(targetPreset, 80.0f), 0.707f);
    auto t1 = makeCoeffs(1, 650.0f, -tilt * 1.4f, 0.707f);
    auto t2 = makeCoeffs(0, 3000.0f, targetPresetGainAt(targetPreset, 3000.0f), 1.1f);
    auto t3 = makeCoeffs(2, 1400.0f, tilt * 1.4f, 0.707f);
    auto t4 = makeCoeffs(2, 6500.0f, treble + targetPresetGainAt(targetPreset, 10000.0f), 0.707f);
    std::array<Coeffs::Ptr, 5> tArr { t0, t1, t2, t3, t4 };
    for (int i = 0; i < kTargetBands; ++i) {
        *targetFiltersL[static_cast<size_t>(i)].coefficients = *tArr[static_cast<size_t>(i)];
        *targetFiltersR[static_cast<size_t>(i)].coefficients = *tArr[static_cast<size_t>(i)];
    }

    // Simulation filters
    const auto& sim = getBuiltinSimulations()[static_cast<size_t>(simIdx)];
    for (int i = 0; i < kMaxSimBands; ++i) {
        Coeffs::Ptr sc;
        if (i < static_cast<int>(sim.bands.size())) {
            const auto& sb = sim.bands[static_cast<size_t>(i)];
            sc = makeCoeffs(sb.type, sb.freq, sb.gainDb, sb.q);
        } else {
            sc = Coeffs::makeAllPass(currentSampleRate, 1000.0f);
        }
        *simFiltersL[static_cast<size_t>(i)].coefficients = *sc;
        *simFiltersR[static_cast<size_t>(i)].coefficients = *sc;
    }

    if (phaseMode == 1) {
        rebuildLinearPhaseFirKernel();
    }

    lastDryWet = mix * 100.0f;
    lastTilt = tilt;
    lastBassTrim = bass;
    lastTrebleTrim = treble;
    lastTargetPreset = targetPreset;
    lastSimIndex = simIdx;
    lastPhaseMode = phaseMode;
    dspDirty.store(false);
}

void CalibreAudioProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) {
    juce::ScopedNoDenormals noDenormals;

    const bool bypass = apvts.getRawParameterValue("bypass")->load() > 0.5f;
    const int phaseMode = static_cast<int>(apvts.getRawParameterValue("phaseMode")->load());
    const float dryWet = apvts.getRawParameterValue("drywet")->load();
    const float tilt = apvts.getRawParameterValue("tilt")->load();
    const float bass = apvts.getRawParameterValue("bassTrim")->load();
    const float treble = apvts.getRawParameterValue("trebleTrim")->load();
    const int targetPreset = static_cast<int>(apvts.getRawParameterValue("targetPreset")->load());
    const bool autoHead = apvts.getRawParameterValue("autoHeadroom")->load() > 0.5f;
    const float manualPreamp = apvts.getRawParameterValue("manualPreamp")->load();
    const float crossfeedAmt = apvts.getRawParameterValue("crossfeed")->load() / 100.0f;
    const int simIdx = juce::jlimit(0, static_cast<int>(getBuiltinSimulations().size()) - 1,
                                    static_cast<int>(apvts.getRawParameterValue("simulation")->load()));
    const int channelMode = static_cast<int>(apvts.getRawParameterValue("channelMode")->load());
    const float balance = apvts.getRawParameterValue("balance")->load();
    const bool swapLR = apvts.getRawParameterValue("swapLR")->load() > 0.5f;
    const bool polInv = apvts.getRawParameterValue("polarity")->load() > 0.5f;
    const bool dim = apvts.getRawParameterValue("dim")->load() > 0.5f;
    const bool mute = apvts.getRawParameterValue("mute")->load() > 0.5f;
    const float outGainDb = apvts.getRawParameterValue("outgain")->load();

    if (std::abs(dryWet - lastDryWet) > 0.05f || std::abs(tilt - lastTilt) > 0.02f
        || std::abs(bass - lastBassTrim) > 0.05f || std::abs(treble - lastTrebleTrim) > 0.05f
        || targetPreset != lastTargetPreset || simIdx != lastSimIndex || phaseMode != lastPhaseMode
        || autoHead != lastAutoHeadroom || std::abs(manualPreamp - lastManualPreamp) > 0.05f) {
        lastAutoHeadroom = autoHead;
        lastManualPreamp = manualPreamp;
        dspDirty.store(true);
    }

    if (dspDirty.load()) {
        updateDspCoefficients();
    }

    const int numSamples = buffer.getNumSamples();
    auto* left = buffer.getWritePointer(0);
    auto* right = buffer.getWritePointer(1);

    // 1. Calibration stage (IIR zero-latency OR FIR linear-phase)
    if (!bypass) {
        if (phaseMode == 1) {
            juce::dsp::AudioBlock<float> block(buffer);
            juce::dsp::ProcessContextReplacing<float> ctx(block);
            firConvolver.process(ctx);
            if (!autoHead) {
                const float adjust = juce::Decibels::decibelsToGain(manualPreamp - computedHeadroomDb.load());
                buffer.applyGain(adjust);
            }
        } else {
            const float preampLin = juce::Decibels::decibelsToGain(autoHead ? computedHeadroomDb.load() : manualPreamp);
            for (int s = 0; s < numSamples; ++s) {
                float l = left[s] * preampLin;
                float r = right[s] * preampLin;
                for (int i = 0; i < kMaxBands; ++i) {
                    l = filtersL[static_cast<size_t>(i)].processSample(l);
                    r = filtersR[static_cast<size_t>(i)].processSample(r);
                }
                for (int i = 0; i < kTargetBands; ++i) {
                    l = targetFiltersL[static_cast<size_t>(i)].processSample(l);
                    r = targetFiltersR[static_cast<size_t>(i)].processSample(r);
                }
                left[s] = l;
                right[s] = r;
            }
        }
    }

    // 2. Crossfeed binaural + Translation simulation + Routing matrix + Master gain
    const auto& sim = getBuiltinSimulations()[static_cast<size_t>(simIdx)];
    const float simCompLin = juce::Decibels::decibelsToGain(sim.compensationGainDb);
    const float directG = 1.0f - crossfeedAmt * 0.25f;
    const float crossG = crossfeedAmt * 0.42f;
    const float pol = polInv ? -1.0f : 1.0f;
    const float balL = balance > 0.0f ? (1.0f - balance) : 1.0f;
    const float balR = balance < 0.0f ? (1.0f + balance) : 1.0f;
    const float outLin = mute ? 0.0f : juce::Decibels::decibelsToGain(outGainDb + (dim ? -18.0f : 0.0f));
    const bool effectiveMono = (channelMode == 1) || sim.mono;

    float maxL = 0.0f, maxR = 0.0f;
    const int dlLen = static_cast<int>(crossfeedDelayL.size());

    for (int s = 0; s < numSamples; ++s) {
        float l = left[s];
        float r = right[s];

        if (crossfeedAmt > 0.005f && dlLen > 2) {
            crossfeedDelayL[static_cast<size_t>(cfWriteIdx)] = l;
            crossfeedDelayR[static_cast<size_t>(cfWriteIdx)] = r;
            const int readIdx = (cfWriteIdx - cfDelaySamples + dlLen) % dlLen;
            const float xL = cfFilterL.processSample(crossfeedDelayL[static_cast<size_t>(readIdx)]);
            const float xR = cfFilterR.processSample(crossfeedDelayR[static_cast<size_t>(readIdx)]);
            cfWriteIdx = (cfWriteIdx + 1) % dlLen;
            const float nl = l * directG + xR * crossG;
            const float nr = r * directG + xL * crossG;
            l = nl; r = nr;
        }

        if (simIdx > 0) {
            for (int i = 0; i < kMaxSimBands; ++i) {
                l = simFiltersL[static_cast<size_t>(i)].processSample(l);
                r = simFiltersR[static_cast<size_t>(i)].processSample(r);
            }
            l *= simCompLin; r *= simCompLin;
        }

        if (effectiveMono || channelMode == 2) {
            const float m = 0.5f * (l + r); l = m; r = m;
        } else if (channelMode == 3) {
            const float side = 0.5f * (l - r); l = side; r = -side;
        } else if (channelMode == 4) {
            r = l;
        } else if (channelMode == 5) {
            l = r;
        }

        if (swapLR) std::swap(l, r);

        l = l * pol * balL * outLin;
        r = r * pol * balR * outLin;

        left[s] = l;
        right[s] = r;
        maxL = std::max(maxL, std::abs(l));
        maxR = std::max(maxR, std::abs(r));
    }

    if (maxL >= 0.995f || maxR >= 0.995f) clipLatched.store(true);
    peakLeftDb.store(juce::Decibels::gainToDecibels(maxL, -90.0f));
    peakRightDb.store(juce::Decibels::gainToDecibels(maxR, -90.0f));
}

bool CalibreAudioProcessor::loadEqualizerApoText(const juce::String& text, const juce::String& name) {
    std::vector<CalibreBand> parsed;
    float preampDb = 0.0f;

    juce::StringArray lines;
    lines.addLines(text);
    for (auto line : lines) {
        line = line.trim();
        if (line.isEmpty() || line.startsWith("#")) continue;
        if (line.startsWithIgnoreCase("Preamp:")) {
            preampDb = line.fromFirstOccurrenceOf(":", false, false).trim().getFloatValue();
            continue;
        }
        if (line.startsWithIgnoreCase("Filter")) {
            auto tokens = juce::StringArray::fromTokens(line.fromFirstOccurrenceOf(":", false, false).trim(), " \t", "");
            if (tokens.size() < 4) continue;
            CalibreBand b;
            b.enabled = tokens[0].equalsIgnoreCase("ON");
            b.type = filterStringToInt(tokens[1]);
            for (int t = 2; t + 1 < tokens.size(); ++t) {
                if (tokens[t].equalsIgnoreCase("Fc")) b.freq = tokens[t + 1].getFloatValue();
                else if (tokens[t].equalsIgnoreCase("Gain")) b.gainDb = tokens[t + 1].getFloatValue();
                else if (tokens[t].equalsIgnoreCase("Q")) b.q = tokens[t + 1].getFloatValue();
            }
            if (b.freq >= 20.0f && b.freq <= 22000.0f) {
                parsed.push_back(b);
                if (parsed.size() >= kMaxBands) break;
            }
        }
    }

    if (parsed.empty()) return false;

    CalibreProfile cp;
    cp.id = "apo_" + juce::String(juce::Time::currentTimeMillis());
    cp.brand = "Importé APO";
    cp.model = name;
    cp.category = "custom";
    cp.subtype = "Equalizer APO (.txt)";
    cp.isCustom = true;
    cp.bands = parsed;

    allProfiles.insert(allProfiles.begin(), cp);
    selectProfileByIndex(0);
    saveCustomProfilesToDisk();
    if (auto* p = apvts.getParameter("manualPreamp")) {
        p->setValueNotifyingHost(p->convertTo0to1(juce::jlimit(-20.0f, 6.0f, preampDb)));
    }
    return true;
}

int CalibreAudioProcessor::loadCalibreJsonPack(const juce::String& jsonText) {
    const auto parsed = juce::JSON::parse(jsonText);
    auto* obj = parsed.getDynamicObject();
    if (!obj) return 0;

    int imported = 0;
    auto ingestArray = [&](const juce::var& arrVar, bool forceCustom) {
        if (!arrVar.isArray()) return;
        for (const auto& item : *arrVar.getArray()) {
            auto* pObj = item.getDynamicObject();
            if (!pObj) continue;
            const auto id = pObj->getProperty("id").toString();
            const bool isCustom = forceCustom || static_cast<bool>(pObj->getProperty("isCustom"));
            if (!isCustom) continue; // built-in profiles are already compiled in!

            CalibreProfile cp;
            cp.id = id.isNotEmpty() ? id : "custom_" + juce::String(imported);
            cp.brand = pObj->getProperty("brand").toString().isNotEmpty() ? pObj->getProperty("brand").toString() : "Personnalisé";
            cp.model = pObj->getProperty("model").toString().isNotEmpty() ? pObj->getProperty("model").toString() : "Profil importé";
            cp.category = pObj->getProperty("category").toString().isNotEmpty() ? pObj->getProperty("category").toString() : "custom";
            cp.subtype = pObj->getProperty("subtype").toString();
            cp.isCustom = true;

            if (auto* bArr = pObj->getProperty("bands").getArray()) {
                for (const auto& bVar : *bArr) {
                    if (auto* bObj = bVar.getDynamicObject()) {
                        CalibreBand b;
                        b.enabled = bObj->hasProperty("enabled") ? static_cast<bool>(bObj->getProperty("enabled")) : true;
                        b.type = filterStringToInt(bObj->getProperty("type").toString());
                        b.freq = juce::jlimit(20.0f, 20000.0f, static_cast<float>(bObj->getProperty("freq")));
                        b.gainDb = juce::jlimit(-20.0f, 20.0f, static_cast<float>(bObj->getProperty("gain")));
                        b.q = juce::jlimit(0.2f, 18.0f, static_cast<float>(bObj->getProperty("q")));
                        cp.bands.push_back(b);
                        if (cp.bands.size() >= kMaxBands) break;
                    }
                }
            }

            // Replace if same id exists, otherwise prepend
            bool replaced = false;
            for (auto& existing : allProfiles) {
                if (existing.id == cp.id) { existing = cp; replaced = true; break; }
            }
            if (!replaced) allProfiles.insert(allProfiles.begin(), cp);
            ++imported;
        }
    };

    ingestArray(obj->getProperty("customProfiles"), true);
    ingestArray(obj->getProperty("profiles"), false);

    // Apply exported active settings if present
    if (auto* tObj = obj->getProperty("target").getDynamicObject()) {
        if (auto* p = apvts.getParameter("drywet")) p->setValueNotifyingHost(p->convertTo0to1(static_cast<float>(tObj->getProperty("dryWet"))));
        if (auto* p = apvts.getParameter("tilt")) p->setValueNotifyingHost(p->convertTo0to1(static_cast<float>(tObj->getProperty("tiltDbPerOct"))));
        if (auto* p = apvts.getParameter("bassTrim")) p->setValueNotifyingHost(p->convertTo0to1(static_cast<float>(tObj->getProperty("bassTrimDb"))));
        if (auto* p = apvts.getParameter("trebleTrim")) p->setValueNotifyingHost(p->convertTo0to1(static_cast<float>(tObj->getProperty("trebleTrimDb"))));
        const auto presetId = tObj->getProperty("presetId").toString();
        const int pIdx = presetId == "harman" ? 1 : presetId == "bk_room" ? 2 : presetId == "mastering_soft" ? 3 : 0;
        if (auto* p = apvts.getParameter("targetPreset")) p->setValueNotifyingHost(p->convertTo0to1(static_cast<float>(pIdx)));
    }
    if (auto* mObj = obj->getProperty("monitoring").getDynamicObject()) {
        if (auto* p = apvts.getParameter("crossfeed")) p->setValueNotifyingHost(p->convertTo0to1(static_cast<float>(mObj->getProperty("crossfeed"))));
        if (auto* p = apvts.getParameter("balance")) p->setValueNotifyingHost(p->convertTo0to1(static_cast<float>(mObj->getProperty("balanceLR"))));
        if (auto* p = apvts.getParameter("outgain")) p->setValueNotifyingHost(p->convertTo0to1(static_cast<float>(mObj->getProperty("outputGainDb"))));
        const int pm = mObj->getProperty("phaseMode").toString() == "linear_phase" ? 1 : 0;
        if (auto* p = apvts.getParameter("phaseMode")) p->setValueNotifyingHost(p->convertTo0to1(static_cast<float>(pm)));
    }
    if (obj->hasProperty("activeProfileId")) {
        selectProfileById(obj->getProperty("activeProfileId").toString());
    }
    if (imported > 0) saveCustomProfilesToDisk();
    dspDirty.store(true);
    return imported;
}

void CalibreAudioProcessor::getStateInformation(juce::MemoryBlock& destData) {
    auto state = apvts.copyState();
    state.setProperty("activeProfileId", activeProfileId, nullptr);
    state.setProperty("activeProfileLabel", activeProfileLabel, nullptr);
    juce::String serialized;
    {
        const juce::ScopedLock sl(bandLock);
        for (const auto& b : activeBands) {
            serialized << (b.enabled ? "1" : "0") << "," << b.type << "," << b.freq << "," << b.gainDb << "," << b.q << ";";
        }
    }
    state.setProperty("bandsData", serialized, nullptr);
    if (auto xml = state.createXml()) copyXmlToBinary(*xml, destData);
}

void CalibreAudioProcessor::setStateInformation(const void* data, int sizeInBytes) {
    if (auto xml = getXmlFromBinary(data, sizeInBytes)) {
        auto vt = juce::ValueTree::fromXml(*xml);
        apvts.replaceState(vt);
        activeProfileId = vt.getProperty("activeProfileId", "beyer-dt770-250").toString();
        activeProfileLabel = vt.getProperty("activeProfileLabel", "Beyerdynamic — DT 770 Pro (250 Ω)").toString();
        auto raw = vt.getProperty("bandsData", "").toString();
        std::vector<CalibreBand> loaded;
        for (const auto& entry : juce::StringArray::fromTokens(raw, ";", "")) {
            auto parts = juce::StringArray::fromTokens(entry, ",", "");
            if (parts.size() == 5) {
                loaded.push_back({ parts[0] == "1", parts[1].getIntValue(), parts[2].getFloatValue(), parts[3].getFloatValue(), parts[4].getFloatValue() });
            }
        }
        if (!loaded.empty()) {
            const juce::ScopedLock sl(bandLock);
            activeBands = std::move(loaded);
        } else {
            selectProfileById(activeProfileId);
        }
        dspDirty.store(true);
    }
}

juce::AudioProcessorEditor* CalibreAudioProcessor::createEditor() {
    return new CalibreAudioProcessorEditor(*this);
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() {
    return new CalibreAudioProcessor();
}
