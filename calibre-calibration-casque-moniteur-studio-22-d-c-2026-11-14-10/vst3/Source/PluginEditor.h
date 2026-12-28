#pragma once

#include "PluginProcessor.h"

class CalibreAudioProcessorEditor : public juce::AudioProcessorEditor,
                                    private juce::Timer {
public:
    explicit CalibreAudioProcessorEditor(CalibreAudioProcessor&);
    ~CalibreAudioProcessorEditor() override = default;

    void paint(juce::Graphics&) override;
    void resized() override;

private:
    void timerCallback() override;
    void refreshProfileCombo();
    void drawFrequencyGraph(juce::Graphics& g, juce::Rectangle<float> bounds);

    CalibreAudioProcessor& processor;

    // Top bar controls
    juce::TextEditor searchBox;
    juce::ComboBox profileBox;
    juce::ComboBox phaseBox;
    juce::ToggleButton bypassBtn { "Bypass A/B" };
    juce::TextButton importBtn { "Importer Pack .json / .txt" };

    // Right target & calibration sliders
    juce::ComboBox targetBox, simBox, channelBox;
    juce::Slider dryWetSlider, tiltSlider, bassSlider, trebleSlider, crossfeedSlider, balanceSlider, outGainSlider;
    juce::Label dryWetLbl, tiltLbl, bassLbl, trebleLbl, crossfeedLbl, balanceLbl, outGainLbl, targetLbl, simLbl, chanLbl;

    // Bottom monitoring toggles
    juce::ToggleButton autoHeadBtn { "Préampli Auto" };
    juce::ToggleButton swapBtn { "Inv. L/R" };
    juce::ToggleButton polBtn { "Ø Polarité" };
    juce::ToggleButton dimBtn { "Dim -18" };
    juce::ToggleButton muteBtn { "Mute" };

    std::vector<int> filteredProfileIndices;

    std::unique_ptr<juce::AudioProcessorValueTreeState::ButtonAttachment> bypassAtt, autoHeadAtt, swapAtt, polAtt, dimAtt, muteAtt;
    std::unique_ptr<juce::AudioProcessorValueTreeState::ComboBoxAttachment> phaseAtt, targetAtt, simAtt, chanAtt;
    std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> dryWetAtt, tiltAtt, bassAtt, trebleAtt, crossfeedAtt, balanceAtt, outGainAtt;
    std::unique_ptr<juce::FileChooser> fileChooser;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(CalibreAudioProcessorEditor)
};
