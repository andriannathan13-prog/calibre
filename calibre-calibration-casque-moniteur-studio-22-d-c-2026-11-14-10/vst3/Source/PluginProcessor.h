#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_dsp/juce_dsp.h>
#include <array>
#include <atomic>
#include <vector>
#include "ProfilesData.h"

struct CalibreBand {
    bool enabled = true;
    int type = 0; // 0=PK, 1=LS, 2=HS, 3=HP, 4=LP, 5=NO
    float freq = 1000.0f;
    float gainDb = 0.0f;
    float q = 1.41f;
};

struct CalibreProfile {
    juce::String id;
    juce::String brand;
    juce::String model;
    juce::String category; // headphone | monitor | custom
    juce::String subtype;
    bool isCustom = false;
    std::vector<CalibreBand> bands;
};

class CalibreAudioProcessor : public juce::AudioProcessor {
public:
    CalibreAudioProcessor();
    ~CalibreAudioProcessor() override = default;

    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override;
    bool isBusesLayoutSupported(const BusesLayout& layouts) const override;
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "Calibre"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 0.05; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram(int) override {}
    const juce::String getProgramName(int) override { return {}; }
    void changeProgramName(int, const juce::String&) override {}

    void getStateInformation(juce::MemoryBlock& destData) override;
    void setStateInformation(const void* data, int sizeInBytes) override;

    // Profile library access (51 embedded + user custom profiles on disk)
    const std::vector<CalibreProfile>& getAllProfiles() const { return allProfiles; }
    void selectProfileByIndex(int index);
    void selectProfileById(const juce::String& id);
    int getActiveProfileIndex() const { return activeProfileIndex; }
    CalibreProfile getActiveProfileSnapshot() const;
    juce::String getActiveProfileName() const;
    int getActiveBandCount() const;

    // Import Equalizer APO (.txt) or Calibre Full Pack (.json)
    bool loadEqualizerApoText(const juce::String& text, const juce::String& name);
    int loadCalibreJsonPack(const juce::String& jsonText);
    bool saveCustomProfilesToDisk();
    void loadCustomProfilesFromDisk();

    // Frequency response evaluation for the live VST3 EQ canvas
    float evaluateCorrectionDb(float freq) const;
    float evaluateTargetDb(float freq) const;
    float evaluateRawDb(float freq) const;
    float getComputedHeadroomDb() const { return computedHeadroomDb.load(); }

    // Live metering
    float getPeakLeftDb() const { return peakLeftDb.load(); }
    float getPeakRightDb() const { return peakRightDb.load(); }
    bool isClipped() const { return clipLatched.load(); }
    void resetClip() { clipLatched.store(false); }

    juce::AudioProcessorValueTreeState apvts;
    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();
    static juce::File getUserProfilesFile();

    static constexpr int kMaxBands = 16;
    static constexpr int kTargetBands = 5;
    static constexpr int kMaxSimBands = 5;

private:
    using IIRFilter = juce::dsp::IIR::Filter<float>;
    using Coeffs = juce::dsp::IIR::Coefficients<float>;

    std::vector<CalibreProfile> allProfiles;
    int activeProfileIndex { 0 };
    std::vector<CalibreBand> activeBands;
    juce::String activeProfileId { "beyer-dt770-250" };
    juce::String activeProfileLabel { "Beyerdynamic — DT 770 Pro (250 Ω)" };

    std::array<IIRFilter, kMaxBands> filtersL;
    std::array<IIRFilter, kMaxBands> filtersR;
    std::array<IIRFilter, kTargetBands> targetFiltersL;
    std::array<IIRFilter, kTargetBands> targetFiltersR;
    std::array<IIRFilter, kMaxSimBands> simFiltersL;
    std::array<IIRFilter, kMaxSimBands> simFiltersR;

    juce::dsp::Convolution firConvolver;
    std::vector<float> crossfeedDelayL;
    std::vector<float> crossfeedDelayR;
    int cfWriteIdx { 0 };
    int cfDelaySamples { 13 };
    IIRFilter cfFilterL;
    IIRFilter cfFilterR;

    double currentSampleRate { 48000.0 };
    juce::CriticalSection bandLock;
    std::atomic<bool> dspDirty { true };
    std::atomic<float> computedHeadroomDb { 0.0f };
    std::atomic<float> peakLeftDb { -90.0f };
    std::atomic<float> peakRightDb { -90.0f };
    std::atomic<bool> clipLatched { false };

    // Cached param snapshot to detect automation/UI changes cheaply
    float lastDryWet { 100.0f };
    float lastTilt { 0.0f };
    float lastBassTrim { 0.0f };
    float lastTrebleTrim { 0.0f };
    int lastTargetPreset { 0 };
    int lastSimIndex { 0 };
    int lastPhaseMode { 0 };
    bool lastAutoHeadroom { true };
    float lastManualPreamp { 0.0f };

    void initBuiltinProfiles();
    void updateDspCoefficients();
    void rebuildLinearPhaseFirKernel();
    float computeSafeHeadroomInternal(const std::vector<CalibreBand>& bList, float mix, int targetIdx, float tilt, float bass, float treble) const;
    static float evalBiquadMagDb(int type, float fc, float gainDb, float q, float freq, double sr);
    static void radix2Fft(std::vector<double>& re, std::vector<double>& im, bool inverse);

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(CalibreAudioProcessor)
};
