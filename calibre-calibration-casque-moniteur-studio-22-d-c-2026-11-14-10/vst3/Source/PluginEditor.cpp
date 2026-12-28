#include "PluginEditor.h"
#include <cmath>

CalibreAudioProcessorEditor::CalibreAudioProcessorEditor(CalibreAudioProcessor& p)
    : AudioProcessorEditor(&p), processor(p) {
    setSize(960, 560);

    // Search & Profile selector (51 embedded + custom)
    addAndMakeVisible(searchBox);
    searchBox.setTextToShowWhenEmpty("Rechercher (Prodipe, Edifier, DT 770…)", juce::Colour(0xff667385));
    searchBox.setColour(juce::TextEditor::backgroundColourId, juce::Colour(0xff161b24));
    searchBox.setColour(juce::TextEditor::textColourId, juce::Colour(0xffe6eaf2));
    searchBox.setColour(juce::TextEditor::outlineColourId, juce::Colour(0x18ffffff));
    searchBox.onTextChange = [this] { refreshProfileCombo(); };

    addAndMakeVisible(profileBox);
    profileBox.setColour(juce::ComboBox::backgroundColourId, juce::Colour(0xff161b24));
    profileBox.setColour(juce::ComboBox::textColourId, juce::Colour(0xffe6eaf2));
    profileBox.setColour(juce::ComboBox::outlineColourId, juce::Colour(0x18ffffff));
    profileBox.onChange = [this] {
        const int sel = profileBox.getSelectedId() - 1;
        if (sel >= 0 && sel < static_cast<int>(filteredProfileIndices.size())) {
            processor.selectProfileByIndex(filteredProfileIndices[static_cast<size_t>(sel)]);
            repaint();
        }
    };

    addAndMakeVisible(phaseBox);
    phaseBox.addItemList({ "Zéro latence (IIR)", "Phase linéaire (FIR)" }, 1);
    phaseBox.setColour(juce::ComboBox::backgroundColourId, juce::Colour(0xff161b24));
    phaseBox.setColour(juce::ComboBox::textColourId, juce::Colour(0xffe6eaf2));

    addAndMakeVisible(importBtn);
    importBtn.setColour(juce::TextButton::buttonColourId, juce::Colour(0xff1d2430));
    importBtn.setColour(juce::TextButton::textColourOffId, juce::Colour(0xff22d3ee));
    importBtn.onClick = [this] {
        fileChooser = std::make_unique<juce::FileChooser>(
            "Importer un Pack Calibre (.json) ou Equalizer APO (.txt)",
            juce::File {},
            "*.json;*.txt");
        fileChooser->launchAsync(
            juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles,
            [this](const juce::FileChooser& fc) {
                const auto file = fc.getResult();
                if (!file.existsAsFile()) return;
                const auto content = file.loadFileAsString();
                if (file.getFileExtension().equalsIgnoreCase(".json")) {
                    processor.loadCalibreJsonPack(content);
                } else {
                    processor.loadEqualizerApoText(content, file.getFileNameWithoutExtension());
                }
                refreshProfileCombo();
                repaint();
            });
    };

    for (auto* btn : { &bypassBtn, &autoHeadBtn, &swapBtn, &polBtn, &dimBtn, &muteBtn }) {
        addAndMakeVisible(*btn);
        btn->setColour(juce::ToggleButton::textColourId, juce::Colour(0xffe6eaf2));
    }

    auto setupCombo = [this](juce::ComboBox& c, juce::Label& l, const juce::String& name, const juce::StringArray& items) {
        addAndMakeVisible(c);
        c.addItemList(items, 1);
        c.setColour(juce::ComboBox::backgroundColourId, juce::Colour(0xff161b24));
        c.setColour(juce::ComboBox::textColourId, juce::Colour(0xffe6eaf2));
        c.setColour(juce::ComboBox::outlineColourId, juce::Colour(0x14ffffff));
        addAndMakeVisible(l);
        l.setText(name, juce::dontSendNotification);
        l.setFont(juce::FontOptions(11.5f, juce::Font::plain));
        l.setColour(juce::Label::textColourId, juce::Colour(0xff98a3b3));
    };

    setupCombo(targetBox, targetLbl, "Courbe cible", { "Linéaire (0 dB)", "Harman Studio", "B&K Pièce", "Mastering doux" });
    setupCombo(simBox, simLbl, "Simulation", { "Linéaire", "Mixcube", "Smartphone", "Voiture", "Club / PA", "Hi-Fi", "Laptop" });
    setupCombo(channelBox, chanLbl, "Canaux", { "Stéréo", "Mono", "Mid", "Side", "Gauche", "Droite" });

    auto setupSlider = [this](juce::Slider& s, juce::Label& l, const juce::String& text) {
        addAndMakeVisible(s);
        s.setSliderStyle(juce::Slider::LinearHorizontal);
        s.setTextBoxStyle(juce::Slider::TextBoxRight, false, 56, 20);
        s.setColour(juce::Slider::thumbColourId, juce::Colour(0xff22d3ee));
        s.setColour(juce::Slider::trackColourId, juce::Colour(0xff22d3ee).withAlpha(0.45f));
        s.setColour(juce::Slider::textBoxTextColourId, juce::Colour(0xffe6eaf2));
        s.setColour(juce::Slider::textBoxOutlineColourId, juce::Colours::transparentBlack);
        addAndMakeVisible(l);
        l.setText(text, juce::dontSendNotification);
        l.setFont(juce::FontOptions(11.5f, juce::Font::plain));
        l.setColour(juce::Label::textColourId, juce::Colour(0xff98a3b3));
    };

    setupSlider(dryWetSlider, dryWetLbl, "Intensité %");
    setupSlider(tiltSlider, tiltLbl, "Tilt dB/oct");
    setupSlider(bassSlider, bassLbl, "Grave 110Hz");
    setupSlider(trebleSlider, trebleLbl, "Aigu 6.5kHz");
    setupSlider(crossfeedSlider, crossfeedLbl, "Crossfeed %");
    setupSlider(balanceSlider, balanceLbl, "Balance L/R");
    setupSlider(outGainSlider, outGainLbl, "Sortie dB");

    bypassAtt = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(processor.apvts, "bypass", bypassBtn);
    autoHeadAtt = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(processor.apvts, "autoHeadroom", autoHeadBtn);
    swapAtt = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(processor.apvts, "swapLR", swapBtn);
    polAtt = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(processor.apvts, "polarity", polBtn);
    dimAtt = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(processor.apvts, "dim", dimBtn);
    muteAtt = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(processor.apvts, "mute", muteBtn);

    phaseAtt = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(processor.apvts, "phaseMode", phaseBox);
    targetAtt = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(processor.apvts, "targetPreset", targetBox);
    simAtt = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(processor.apvts, "simulation", simBox);
    chanAtt = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(processor.apvts, "channelMode", channelBox);

    dryWetAtt = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(processor.apvts, "drywet", dryWetSlider);
    tiltAtt = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(processor.apvts, "tilt", tiltSlider);
    bassAtt = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(processor.apvts, "bassTrim", bassSlider);
    trebleAtt = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(processor.apvts, "trebleTrim", trebleSlider);
    crossfeedAtt = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(processor.apvts, "crossfeed", crossfeedSlider);
    balanceAtt = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(processor.apvts, "balance", balanceSlider);
    outGainAtt = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(processor.apvts, "outgain", outGainSlider);

    refreshProfileCombo();
    startTimerHz(20);
}

void CalibreAudioProcessorEditor::refreshProfileCombo() {
    const auto query = searchBox.getText().trim().toLowerCase();
    const auto& list = processor.getAllProfiles();
    filteredProfileIndices.clear();
    profileBox.clear(juce::dontSendNotification);

    int itemId = 1;
    int activeComboId = 1;
    for (size_t i = 0; i < list.size(); ++i) {
        const auto& p = list[i];
        const auto label = p.brand + " — " + p.model;
        if (query.isNotEmpty() && !(label + " " + p.subtype + " " + p.category).toLowerCase().contains(query)) {
            continue;
        }
        profileBox.addItem(label, itemId);
        filteredProfileIndices.push_back(static_cast<int>(i));
        if (static_cast<int>(i) == processor.getActiveProfileIndex()) {
            activeComboId = itemId;
        }
        ++itemId;
    }
    if (!filteredProfileIndices.empty()) {
        profileBox.setSelectedId(activeComboId, juce::dontSendNotification);
    }
}

void CalibreAudioProcessorEditor::timerCallback() {
    repaint();
}

void CalibreAudioProcessorEditor::drawFrequencyGraph(juce::Graphics& g, juce::Rectangle<float> bounds) {
    g.setColour(juce::Colour(0xff0d1016));
    g.fillRoundedRectangle(bounds, 8.0f);
    g.setColour(juce::Colour(0x16ffffff));
    g.drawRoundedRectangle(bounds, 8.0f, 1.0f);

    const auto plot = bounds.reduced(38.0f, 24.0f);
    constexpr float rangeDb = 18.0f;
    const float logMin = std::log10(20.0f);
    const float logMax = std::log10(20000.0f);

    auto freqToX = [&](float f) { return plot.getX() + ((std::log10(std::max(20.0f, std::min(20000.0f, f))) - logMin) / (logMax - logMin)) * plot.getWidth(); };
    auto dbToY = [&](float db) { return plot.getCentreY() - (juce::jlimit(-rangeDb, rangeDb, db) / (rangeDb * 2.0f)) * plot.getHeight(); };

    // Grid
    g.setFont(juce::FontOptions(10.0f, juce::Font::plain));
    for (float f : { 20.0f, 50.0f, 100.0f, 200.0f, 500.0f, 1000.0f, 2000.0f, 5000.0f, 10000.0f, 20000.0f }) {
        const float x = freqToX(f);
        g.setColour(juce::Colour(0x0dffffff));
        g.drawVerticalLine(static_cast<int>(x), plot.getY(), plot.getBottom());
        g.setColour(juce::Colour(0xff6e7a8d));
        const juce::String txt = f >= 1000.0f ? juce::String(static_cast<int>(f / 1000.0f)) + "k" : juce::String(static_cast<int>(f));
        g.drawText(txt, static_cast<int>(x - 16), static_cast<int>(plot.getBottom() + 4), 32, 14, juce::Justification::centred);
    }

    for (int db = -18; db <= 18; db += 6) {
        const float y = dbToY(static_cast<float>(db));
        g.setColour(db == 0 ? juce::Colour(0x38ffffff) : juce::Colour(0x0cffffff));
        g.drawHorizontalLine(static_cast<int>(y), plot.getX(), plot.getRight());
        g.setColour(db == 0 ? juce::Colour(0xffcbd5e1) : juce::Colour(0xff6e7a8d));
        g.drawText((db > 0 ? "+" : "") + juce::String(db), static_cast<int>(bounds.getX() + 2), static_cast<int>(y - 7), 32, 14, juce::Justification::right);
    }

    constexpr int pts = 180;
    juce::Path rawPath, targetPath, eqPath, afterPath;
    const bool bypass = processor.apvts.getRawParameterValue("bypass")->load() > 0.5f;

    for (int i = 0; i < pts; ++i) {
        const float t = static_cast<float>(i) / (pts - 1);
        const float f = std::pow(10.0f, logMin + t * (logMax - logMin));
        const float x = freqToX(f);
        const float raw = processor.evaluateRawDb(f);
        const float tgt = processor.evaluateTargetDb(f);
        const float corr = processor.evaluateCorrectionDb(f);
        const float aft = raw + (bypass ? 0.0f : corr);

        if (i == 0) {
            rawPath.startNewSubPath(x, dbToY(raw));
            targetPath.startNewSubPath(x, dbToY(tgt));
            eqPath.startNewSubPath(x, dbToY(corr));
            afterPath.startNewSubPath(x, dbToY(aft));
        } else {
            rawPath.lineTo(x, dbToY(raw));
            targetPath.lineTo(x, dbToY(tgt));
            eqPath.lineTo(x, dbToY(corr));
            afterPath.lineTo(x, dbToY(aft));
        }
    }

    g.setColour(juce::Colour(0xc8f59e0b));
    g.strokePath(rawPath, juce::PathStrokeType(1.4f));

    g.setColour(juce::Colour(0x90cbd5e1));
    g.strokePath(targetPath, juce::PathStrokeType(1.2f));

    g.setColour(bypass ? juce::Colour(0x6034d399) : juce::Colour(0xe834d399));
    g.strokePath(afterPath, juce::PathStrokeType(1.8f));

    g.setColour(bypass ? juce::Colour(0x7094a3b8) : juce::Colour(0xff22d3ee));
    g.strokePath(eqPath, juce::PathStrokeType(2.2f));

    // Legend
    g.setFont(juce::FontOptions(10.5f, juce::Font::plain));
    g.setColour(juce::Colour(0xfff59e0b)); g.drawText("Avant", static_cast<int>(plot.getX() + 6), static_cast<int>(plot.getY() + 4), 48, 14, juce::Justification::left);
    g.setColour(juce::Colour(0xffcbd5e1)); g.drawText("Cible", static_cast<int>(plot.getX() + 54), static_cast<int>(plot.getY() + 4), 48, 14, juce::Justification::left);
    g.setColour(juce::Colour(0xff22d3ee)); g.drawText("Correction EQ", static_cast<int>(plot.getX() + 100), static_cast<int>(plot.getY() + 4), 84, 14, juce::Justification::left);
    g.setColour(juce::Colour(0xff34d399)); g.drawText("Après", static_cast<int>(plot.getX() + 188), static_cast<int>(plot.getY() + 4), 48, 14, juce::Justification::left);
}

void CalibreAudioProcessorEditor::paint(juce::Graphics& g) {
    g.fillAll(juce::Colour(0xff0b0d11));

    // Top bar background
    g.setColour(juce::Colour(0xff10141b));
    g.fillRect(0, 0, getWidth(), 54);
    g.setColour(juce::Colour(0x16ffffff));
    g.drawHorizontalLine(54, 0.0f, static_cast<float>(getWidth()));

    g.setColour(juce::Colour(0xffe6eaf2));
    g.setFont(juce::FontOptions(18.0f, juce::Font::bold));
    g.drawText("Calibre", 18, 12, 90, 30, juce::Justification::centredLeft);

    // Main EQ graph
    drawFrequencyGraph(g, juce::Rectangle<float>(16.0f, 68.0f, 616.0f, 396.0f));

    // Right console panel
    g.setColour(juce::Colour(0xff10141b));
    g.fillRoundedRectangle(646.0f, 68.0f, 298.0f, 396.0f, 8.0f);
    g.setColour(juce::Colour(0x16ffffff));
    g.drawRoundedRectangle(646.0f, 68.0f, 298.0f, 396.0f, 8.0f, 1.0f);

    // Bottom status bar & stereo peak meters
    g.setColour(juce::Colour(0xff10141b));
    g.fillRoundedRectangle(16.0f, 478.0f, 928.0f, 66.0f, 8.0f);
    g.setColour(juce::Colour(0x16ffffff));
    g.drawRoundedRectangle(16.0f, 478.0f, 928.0f, 66.0f, 8.0f, 1.0f);

    // Headroom & profile readout
    g.setFont(juce::FontOptions(11.0f, juce::Font::plain));
    g.setColour(juce::Colour(0xff98a3b3));
    const auto info = "Profil : " + processor.getActiveProfileName()
                    + "  ·  " + juce::String(processor.getActiveBandCount()) + " filtres"
                    + "  ·  Préampli sécurité : " + juce::String(processor.getComputedHeadroomDb(), 1) + " dB";
    g.drawText(info, 28, 486, 560, 18, juce::Justification::centredLeft);

    // Stereo peak meters
    auto drawMeter = [&](const juce::String& lbl, float db, float y) {
        const float pct = juce::jlimit(0.0f, 1.0f, (db + 60.0f) / 63.0f);
        g.setColour(juce::Colour(0xff7b8798));
        g.drawText(lbl, 636, static_cast<int>(y - 2), 14, 14, juce::Justification::left);
        g.setColour(juce::Colour(0x12ffffff));
        g.fillRoundedRectangle(654.0f, y, 224.0f, 10.0f, 2.0f);
        g.setColour(db > -1.0f ? juce::Colour(0xfffb7185) : (db > -6.0f ? juce::Colour(0xfff59e0b) : juce::Colour(0xff34d399)));
        g.fillRoundedRectangle(654.0f, y, 224.0f * pct, 10.0f, 2.0f);
        g.setColour(juce::Colour(0xff98a3b3));
        g.drawText(db <= -80.0f ? "-inf" : juce::String(db, 1), 884, static_cast<int>(y - 2), 48, 14, juce::Justification::right);
    };
    drawMeter("L", processor.getPeakLeftDb(), 493.0f);
    drawMeter("R", processor.getPeakRightDb(), 516.0f);
}

void CalibreAudioProcessorEditor::resized() {
    searchBox.setBounds(100, 14, 185, 26);
    profileBox.setBounds(294, 14, 240, 26);
    phaseBox.setBounds(542, 14, 146, 26);
    importBtn.setBounds(696, 14, 148, 26);
    bypassBtn.setBounds(852, 14, 96, 26);

    const int rx = 660;
    const int rw = 270;
    int y = 82;

    targetLbl.setBounds(rx, y, 90, 22);
    targetBox.setBounds(rx + 90, y, rw - 90, 24);
    y += 34;

    simLbl.setBounds(rx, y, 90, 22);
    simBox.setBounds(rx + 90, y, rw - 90, 24);
    y += 34;

    chanLbl.setBounds(rx, y, 90, 22);
    channelBox.setBounds(rx + 90, y, rw - 90, 24);
    y += 38;

    auto placeSlider = [&](juce::Label& l, juce::Slider& s) {
        l.setBounds(rx, y, 82, 22);
        s.setBounds(rx + 84, y, rw - 84, 22);
        y += 34;
    };

    placeSlider(dryWetLbl, dryWetSlider);
    placeSlider(tiltLbl, tiltSlider);
    placeSlider(bassLbl, bassSlider);
    placeSlider(trebleLbl, trebleSlider);
    placeSlider(crossfeedLbl, crossfeedSlider);
    placeSlider(balanceLbl, balanceSlider);
    placeSlider(outGainLbl, outGainSlider);

    // Bottom monitoring toggles
    autoHeadBtn.setBounds(28, 510, 128, 24);
    swapBtn.setBounds(162, 510, 92, 24);
    polBtn.setBounds(260, 510, 102, 24);
    dimBtn.setBounds(368, 510, 92, 24);
    muteBtn.setBounds(466, 510, 80, 24);
}
