// Auto-generated from src/data/profiles.ts — DO NOT EDIT MANUALLY
// Run: npx tsx scripts/generate-vst3-profiles.ts
#pragma once

#include <vector>
#include <string>

struct BuiltinBandData {
    bool enabled;
    int type; // 0=PK, 1=LS, 2=HS, 3=HP, 4=LP, 5=NO
    float freq;
    float gainDb;
    float q;
};

struct BuiltinProfileData {
    const char* id;
    const char* brand;
    const char* model;
    const char* category; // headphone | monitor | custom
    const char* subtype;
    std::vector<BuiltinBandData> bands;
};

struct BuiltinSimData {
    const char* id;
    const char* name;
    bool mono;
    float compensationGainDb;
    std::vector<BuiltinBandData> bands;
};

inline const std::vector<BuiltinProfileData>& getBuiltinProfiles() {
    static const std::vector<BuiltinProfileData> kProfiles = {
        { "beyer-dt770-250", "Beyerdynamic", "DT 770 Pro (250 Ω)", "headphone", "Fermé · 250 Ω", { { true, 1, 105.0f, -2.50f, 0.71f }, { true, 0, 210.0f, 2.20f, 1.80f }, { true, 0, 680.0f, -0.80f, 1.20f }, { true, 0, 3700.0f, 3.60f, 2.60f }, { true, 0, 5800.0f, -3.20f, 4.00f }, { true, 0, 8400.0f, -5.80f, 4.20f }, { true, 2, 11000.0f, -2.20f, 0.71f } } },
        { "beyer-dt770-80", "Beyerdynamic", "DT 770 Pro (80 Ω)", "headphone", "Fermé · 80 Ω", { { true, 1, 95.0f, -3.20f, 0.71f }, { true, 0, 220.0f, 1.80f, 1.60f }, { true, 0, 3500.0f, 3.10f, 2.40f }, { true, 0, 6000.0f, -2.60f, 3.80f }, { true, 0, 8600.0f, -4.80f, 3.60f }, { true, 2, 12000.0f, -1.80f, 0.71f } } },
        { "beyer-dt990-250", "Beyerdynamic", "DT 990 Pro (250 Ω)", "headphone", "Ouvert · 250 Ω", { { true, 1, 100.0f, -3.00f, 0.71f }, { true, 0, 165.0f, -2.40f, 1.40f }, { true, 0, 720.0f, 1.20f, 1.10f }, { true, 0, 2400.0f, 1.80f, 1.80f }, { true, 0, 5900.0f, -3.40f, 3.20f }, { true, 0, 8500.0f, -6.20f, 3.80f }, { true, 2, 11500.0f, -3.50f, 0.71f } } },
        { "beyer-dt1990-anal", "Beyerdynamic", "DT 1990 Pro (Analytique)", "headphone", "Ouvert · 250 Ω", { { true, 1, 75.0f, 2.20f, 0.71f }, { true, 0, 180.0f, -1.60f, 1.50f }, { true, 0, 4100.0f, 1.50f, 2.50f }, { true, 0, 8200.0f, -6.40f, 4.40f }, { true, 2, 12000.0f, -2.00f, 0.71f } } },
        { "senn-hd600", "Sennheiser", "HD 600", "headphone", "Ouvert · 300 Ω", { { true, 1, 90.0f, 4.80f, 0.71f }, { true, 0, 210.0f, -1.20f, 1.40f }, { true, 0, 1350.0f, -0.80f, 1.50f }, { true, 0, 3350.0f, -2.10f, 2.20f }, { true, 0, 5800.0f, 1.40f, 2.40f }, { true, 2, 10500.0f, 1.20f, 0.71f } } },
        { "senn-hd650", "Sennheiser", "HD 650 / HD 6XX", "headphone", "Ouvert · 300 Ω", { { true, 1, 88.0f, 5.20f, 0.71f }, { true, 0, 190.0f, -2.30f, 1.20f }, { true, 0, 1100.0f, -0.90f, 1.40f }, { true, 0, 3100.0f, 1.20f, 2.00f }, { true, 0, 5400.0f, 2.00f, 2.40f }, { true, 2, 9500.0f, 2.50f, 0.71f } } },
        { "senn-hd490-prod", "Sennheiser", "HD 490 Pro (Mixing Pads)", "headphone", "Ouvert · 130 Ω", { { true, 1, 70.0f, 2.60f, 0.71f }, { true, 0, 180.0f, -1.00f, 1.50f }, { true, 0, 2600.0f, 1.10f, 2.20f }, { true, 0, 5600.0f, -2.40f, 3.80f }, { true, 2, 11000.0f, 1.00f, 0.71f } } },
        { "at-m50x", "Audio-Technica", "ATH-M50x", "headphone", "Fermé · 38 Ω", { { true, 1, 100.0f, -2.80f, 0.71f }, { true, 0, 155.0f, -3.10f, 1.40f }, { true, 0, 460.0f, 1.80f, 1.60f }, { true, 0, 2400.0f, 1.50f, 2.00f }, { true, 0, 4400.0f, -2.90f, 3.20f }, { true, 0, 9800.0f, -3.50f, 2.80f } } },
        { "at-r70x", "Audio-Technica", "ATH-R70x", "headphone", "Ouvert · 470 Ω", { { true, 1, 70.0f, 3.20f, 0.71f }, { true, 0, 180.0f, -2.10f, 1.20f }, { true, 0, 3200.0f, 1.40f, 2.10f }, { true, 0, 5900.0f, -1.80f, 3.50f }, { true, 2, 9500.0f, 2.00f, 0.71f } } },
        { "sony-mdr7506", "Sony", "MDR-7506", "headphone", "Fermé · 63 Ω", { { true, 1, 80.0f, 2.20f, 0.71f }, { true, 0, 250.0f, -1.90f, 1.50f }, { true, 0, 1000.0f, 1.40f, 1.30f }, { true, 0, 3200.0f, -4.20f, 2.60f }, { true, 0, 5400.0f, -2.50f, 3.40f }, { true, 0, 9200.0f, -4.60f, 3.00f } } },
        { "akg-k702", "AKG", "K702", "headphone", "Ouvert · 62 Ω", { { true, 1, 95.0f, 5.40f, 0.71f }, { true, 0, 210.0f, -1.20f, 1.40f }, { true, 0, 2150.0f, -2.60f, 2.20f }, { true, 0, 6800.0f, -3.40f, 3.40f }, { true, 2, 11000.0f, 0.90f, 0.71f } } },
        { "focal-clear-mg", "Focal", "Clear Mg Professional", "headphone", "Ouvert · 55 Ω", { { true, 1, 65.0f, 2.10f, 0.71f }, { true, 0, 145.0f, -1.50f, 1.60f }, { true, 0, 1200.0f, -1.40f, 2.40f }, { true, 0, 3600.0f, 1.80f, 2.20f }, { true, 0, 6200.0f, -1.50f, 3.60f }, { true, 2, 10000.0f, 2.20f, 0.71f } } },
        { "neumann-ndh30", "Neumann", "NDH 30", "headphone", "Ouvert · 120 Ω", { { true, 1, 65.0f, 1.40f, 0.71f }, { true, 0, 240.0f, -0.90f, 1.60f }, { true, 0, 3400.0f, 1.20f, 2.50f }, { true, 0, 7600.0f, -1.90f, 4.00f } } },
        { "audeze-lcdx", "Audeze", "LCD-X (2021)", "headphone", "Planar ouvert · 20 Ω", { { true, 1, 75.0f, 2.80f, 0.71f }, { true, 0, 900.0f, -1.60f, 1.60f }, { true, 0, 3700.0f, 4.40f, 1.90f }, { true, 0, 6200.0f, -2.20f, 3.50f }, { true, 2, 10500.0f, 2.40f, 0.71f } } },
        { "hifiman-sundara", "HiFiMAN", "Sundara", "headphone", "Planar ouvert · 37 Ω", { { true, 1, 90.0f, 4.00f, 0.71f }, { true, 0, 1900.0f, 2.20f, 2.20f }, { true, 0, 4600.0f, -1.40f, 3.00f }, { true, 0, 8400.0f, -2.90f, 3.60f } } },
        { "prodipe-pro580", "Prodipe", "Pro 580", "headphone", "Fermé · 32 Ω · Rareté", { { true, 1, 80.0f, 1.80f, 0.71f }, { true, 0, 165.0f, -4.40f, 1.30f }, { true, 0, 420.0f, -1.80f, 1.60f }, { true, 0, 1450.0f, 2.20f, 1.50f }, { true, 0, 3200.0f, 3.00f, 2.00f }, { true, 0, 7100.0f, -4.20f, 3.40f }, { true, 2, 11000.0f, -1.80f, 0.71f } } },
        { "prodipe-pro880", "Prodipe", "Pro 880", "headphone", "Fermé · 32 Ω", { { true, 1, 95.0f, -2.80f, 0.71f }, { true, 0, 210.0f, -2.20f, 1.50f }, { true, 0, 1150.0f, 1.60f, 1.40f }, { true, 0, 3400.0f, 2.40f, 2.10f }, { true, 0, 6800.0f, -3.50f, 3.20f }, { true, 2, 10500.0f, -1.50f, 0.71f } } },
        { "superlux-hd681", "Superlux", "HD 681", "headphone", "Semi-ouvert · 32 Ω", { { true, 1, 90.0f, -2.40f, 0.71f }, { true, 0, 260.0f, 1.90f, 1.50f }, { true, 0, 1800.0f, 1.50f, 1.80f }, { true, 0, 5200.0f, -3.20f, 3.00f }, { true, 0, 8400.0f, -6.50f, 3.60f }, { true, 2, 11500.0f, -2.80f, 0.71f } } },
        { "superlux-hd668b", "Superlux", "HD 668B", "headphone", "Semi-ouvert · 56 Ω", { { true, 1, 80.0f, -1.80f, 0.71f }, { true, 0, 240.0f, 1.60f, 1.60f }, { true, 0, 3600.0f, 1.80f, 2.20f }, { true, 0, 6000.0f, -2.80f, 3.40f }, { true, 0, 8300.0f, -5.60f, 3.80f }, { true, 2, 12000.0f, -2.20f, 0.71f } } },
        { "samson-sr850", "Samson", "SR850", "headphone", "Semi-ouvert · 32 Ω", { { true, 1, 95.0f, -2.10f, 0.71f }, { true, 0, 290.0f, 1.70f, 1.50f }, { true, 0, 4400.0f, -2.40f, 2.60f }, { true, 0, 8200.0f, -6.00f, 3.50f }, { true, 2, 11000.0f, -2.50f, 0.71f } } },
        { "behringer-bh470", "Behringer", "BH470", "headphone", "Fermé · 32 Ω", { { true, 1, 75.0f, 1.60f, 0.71f }, { true, 0, 145.0f, -4.60f, 1.30f }, { true, 0, 520.0f, -1.50f, 1.60f }, { true, 0, 2400.0f, 2.80f, 1.70f }, { true, 0, 4900.0f, 2.00f, 2.40f }, { true, 2, 9500.0f, 1.80f, 0.71f } } },
        { "behringer-hpm1000", "Behringer", "HPM1000", "headphone", "Fermé · 32 Ω", { { true, 1, 80.0f, 2.80f, 0.71f }, { true, 0, 220.0f, -4.80f, 1.40f }, { true, 0, 900.0f, 1.60f, 1.30f }, { true, 0, 3100.0f, 3.80f, 1.80f }, { true, 0, 7400.0f, -2.60f, 3.00f }, { true, 2, 10500.0f, 2.40f, 0.71f } } },
        { "tascam-th02", "Tascam", "TH-02", "headphone", "Fermé · 32 Ω", { { true, 1, 70.0f, 2.20f, 0.71f }, { true, 0, 180.0f, -3.60f, 1.40f }, { true, 0, 1300.0f, 1.80f, 1.50f }, { true, 0, 3400.0f, 2.20f, 2.00f }, { true, 0, 6200.0f, -3.40f, 3.00f } } },
        { "oneodio-pro10", "OneOdio", "Pro-10 / Pro-50", "headphone", "Fermé DJ/MAO · 32 Ω", { { true, 1, 95.0f, -4.80f, 0.71f }, { true, 0, 175.0f, -3.80f, 1.30f }, { true, 0, 640.0f, 1.80f, 1.40f }, { true, 0, 2600.0f, 3.20f, 1.80f }, { true, 0, 6500.0f, -2.80f, 3.20f }, { true, 2, 10000.0f, 1.40f, 0.71f } } },
        { "roland-rh5", "Roland", "RH-5", "headphone", "Fermé · 32 Ω", { { true, 1, 85.0f, -2.20f, 0.71f }, { true, 0, 230.0f, -2.40f, 1.50f }, { true, 0, 1400.0f, 1.50f, 1.60f }, { true, 0, 3600.0f, 2.20f, 2.20f }, { true, 2, 9500.0f, 1.80f, 0.71f } } },
        { "mackie-mc100", "Mackie", "MC-100", "headphone", "Fermé · 32 Ω", { { true, 1, 90.0f, -2.60f, 0.71f }, { true, 0, 190.0f, -2.50f, 1.40f }, { true, 0, 1250.0f, 1.70f, 1.50f }, { true, 0, 3500.0f, 2.00f, 2.20f }, { true, 0, 7800.0f, -3.10f, 3.40f } } },
        { "senn-hd206", "Sennheiser", "HD 206", "headphone", "Fermé · 24 Ω", { { true, 1, 75.0f, 2.80f, 0.71f }, { true, 0, 210.0f, -3.20f, 1.40f }, { true, 0, 1600.0f, 2.00f, 1.50f }, { true, 0, 4200.0f, 2.20f, 2.20f }, { true, 2, 9000.0f, -1.80f, 0.71f } } },
        { "yamaha-hs5", "Yamaha", "HS5", "monitor", "Actif 2 voies · 5\"", { { true, 1, 88.0f, 3.80f, 0.71f }, { true, 0, 260.0f, -1.60f, 1.80f }, { true, 0, 1050.0f, -2.60f, 2.20f }, { true, 0, 3200.0f, 1.20f, 1.90f }, { true, 2, 10000.0f, -1.20f, 0.71f } } },
        { "yamaha-hs7", "Yamaha", "HS7", "monitor", "Actif 2 voies · 6.5\"", { { true, 1, 72.0f, 2.40f, 0.71f }, { true, 0, 145.0f, -1.80f, 2.10f }, { true, 0, 950.0f, -2.10f, 2.00f }, { true, 0, 2900.0f, 1.00f, 2.20f }, { true, 2, 11000.0f, -1.40f, 0.71f } } },
        { "yamaha-hs8", "Yamaha", "HS8", "monitor", "Actif 2 voies · 8\"", { { true, 0, 68.0f, -2.20f, 2.80f }, { true, 0, 128.0f, -2.50f, 2.20f }, { true, 0, 880.0f, -1.70f, 2.00f }, { true, 0, 2700.0f, 0.90f, 2.40f }, { true, 2, 11500.0f, -1.00f, 0.71f } } },
        { "krk-rokit5-g4", "KRK", "Rokit 5 G4", "monitor", "Actif 2 voies · 5\"", { { true, 1, 95.0f, -2.40f, 0.71f }, { true, 0, 135.0f, -3.20f, 1.80f }, { true, 0, 480.0f, 1.50f, 1.70f }, { true, 0, 2600.0f, 1.40f, 2.00f }, { true, 2, 8500.0f, -1.50f, 0.71f } } },
        { "focal-alpha65-evo", "Focal", "Alpha 65 Evo", "monitor", "Actif 2 voies · 6.5\"", { { true, 0, 115.0f, -2.10f, 2.00f }, { true, 0, 320.0f, 0.90f, 1.50f }, { true, 0, 2200.0f, 1.10f, 2.10f }, { true, 0, 5600.0f, -1.60f, 3.20f }, { true, 2, 11000.0f, -0.80f, 0.71f } } },
        { "adam-t7v", "ADAM Audio", "T7V", "monitor", "Actif 2 voies · 7\" · U-ART", { { true, 1, 82.0f, -2.20f, 0.71f }, { true, 0, 160.0f, -1.80f, 1.90f }, { true, 0, 1400.0f, 1.10f, 1.80f }, { true, 2, 9200.0f, -2.60f, 0.71f } } },
        { "genelec-8030c", "Genelec", "8030C", "monitor", "Actif 2 voies · 5\"", { { true, 1, 68.0f, 1.50f, 0.71f }, { true, 0, 165.0f, -1.80f, 2.60f }, { true, 0, 3200.0f, -0.70f, 2.20f } } },
        { "neumann-kh120ii", "Neumann", "KH 120 II", "monitor", "Actif 2 voies · 5.25\"", { { true, 0, 140.0f, -1.50f, 2.80f }, { true, 0, 290.0f, 0.70f, 2.10f }, { true, 2, 12000.0f, -0.50f, 0.71f } } },
        { "kali-lp6-v2", "Kali Audio", "LP-6 v2", "monitor", "Actif 2 voies · 6.5\"", { { true, 1, 68.0f, 1.40f, 0.71f }, { true, 0, 275.0f, -1.70f, 2.40f }, { true, 0, 2400.0f, -1.30f, 2.20f }, { true, 2, 10000.0f, -0.90f, 0.71f } } },
        { "jbl-305p", "JBL", "305P MkII", "monitor", "Actif 2 voies · 5\"", { { true, 0, 112.0f, -2.60f, 2.10f }, { true, 0, 360.0f, 1.10f, 1.80f }, { true, 0, 1900.0f, 1.40f, 2.30f }, { true, 2, 9500.0f, -1.60f, 0.71f } } },
        { "edifier-r1080bt", "Edifier", "R1080BT", "monitor", "Hi-Fi active 2 voies · 4\" · BT", { { true, 3, 58.0f, 0.00f, 0.71f }, { true, 0, 135.0f, -3.80f, 1.80f }, { true, 0, 310.0f, 1.20f, 1.60f }, { true, 0, 1750.0f, 2.20f, 1.80f }, { true, 0, 4600.0f, -1.50f, 2.60f }, { true, 2, 9500.0f, -1.80f, 0.71f } } },
        { "edifier-r1280t", "Edifier", "R1280T / R1280DB", "monitor", "Hi-Fi active 2 voies · 4\"", { { true, 3, 55.0f, 0.00f, 0.71f }, { true, 0, 125.0f, -4.10f, 1.90f }, { true, 0, 280.0f, 1.30f, 1.50f }, { true, 0, 1900.0f, 1.90f, 2.00f }, { true, 0, 5200.0f, -1.60f, 2.80f }, { true, 2, 10000.0f, -1.50f, 0.71f } } },
        { "edifier-r1700bt", "Edifier", "R1700BT", "monitor", "Hi-Fi active 2 voies · 4\" · DSP", { { true, 1, 75.0f, 1.50f, 0.71f }, { true, 0, 140.0f, -3.40f, 1.70f }, { true, 0, 1400.0f, 2.00f, 1.60f }, { true, 0, 3800.0f, -1.40f, 2.40f }, { true, 2, 10500.0f, -1.20f, 0.71f } } },
        { "edifier-r1850db", "Edifier", "R1850DB / R1855DB", "monitor", "Hi-Fi active 2 voies · 4\"", { { true, 0, 115.0f, -3.60f, 1.90f }, { true, 0, 320.0f, 1.10f, 1.60f }, { true, 0, 2100.0f, 1.70f, 1.90f }, { true, 0, 6200.0f, -1.90f, 3.00f }, { true, 2, 11000.0f, -1.00f, 0.71f } } },
        { "edifier-mr4", "Edifier", "MR4 (Mode Monitor)", "monitor", "Compact studio/Hi-Fi · 4\"", { { true, 1, 70.0f, 2.20f, 0.71f }, { true, 0, 175.0f, -2.60f, 2.00f }, { true, 0, 2800.0f, 2.10f, 2.20f }, { true, 0, 5800.0f, -1.80f, 3.20f }, { true, 2, 11500.0f, 0.90f, 0.71f } } },
        { "presonus-eris-e35", "PreSonus", "Eris E3.5 / Eris 3.5", "monitor", "Compact 2 voies · 3.5\"", { { true, 3, 68.0f, 0.00f, 0.71f }, { true, 0, 125.0f, -3.50f, 1.90f }, { true, 0, 360.0f, 1.40f, 1.60f }, { true, 0, 1650.0f, -1.60f, 2.00f }, { true, 0, 4400.0f, 1.60f, 2.40f }, { true, 2, 10000.0f, -1.80f, 0.71f } } },
        { "presonus-eris-e45", "PreSonus", "Eris E4.5", "monitor", "Compact 2 voies · 4.5\"", { { true, 0, 130.0f, -3.10f, 2.00f }, { true, 0, 380.0f, 1.00f, 1.70f }, { true, 0, 2200.0f, -1.50f, 2.20f }, { true, 2, 9500.0f, -1.40f, 0.71f } } },
        { "mackie-cr3x-cr4x", "Mackie", "CR3-X / CR4-X", "monitor", "Multimédia / MAO · 3\"–4\"", { { true, 3, 62.0f, 0.00f, 0.71f }, { true, 0, 145.0f, -4.60f, 1.60f }, { true, 0, 520.0f, 1.60f, 1.50f }, { true, 0, 2300.0f, 2.40f, 1.90f }, { true, 2, 9000.0f, -2.00f, 0.71f } } },
        { "maudio-bx3-bx4", "M-Audio", "BX3 / BX4", "monitor", "Compact MAO · 3.5\"–4.5\"", { { true, 0, 130.0f, -3.80f, 1.80f }, { true, 0, 440.0f, 1.20f, 1.60f }, { true, 0, 2600.0f, 1.50f, 2.10f }, { true, 2, 9500.0f, -1.70f, 0.71f } } },
        { "audioengine-a2plus", "Audioengine", "A2+", "monitor", "Hi-Fi bureau · 2.75\"", { { true, 3, 65.0f, 0.00f, 0.71f }, { true, 0, 160.0f, -4.40f, 1.80f }, { true, 0, 580.0f, 1.50f, 1.60f }, { true, 0, 2400.0f, 1.40f, 2.00f }, { true, 2, 10000.0f, -1.20f, 0.71f } } },
        { "klipsch-r41pm", "Klipsch", "R-41PM / R-51PM", "monitor", "Hi-Fi pavillon · 4\"–5.25\"", { { true, 1, 95.0f, -2.50f, 0.71f }, { true, 0, 180.0f, -1.80f, 1.60f }, { true, 0, 1300.0f, 1.80f, 1.50f }, { true, 0, 3800.0f, -2.80f, 2.40f }, { true, 2, 8000.0f, -3.20f, 0.71f } } },
        { "triangle-borea-br03", "Triangle", "Borea BR02 / BR03", "monitor", "Hi-Fi bibliothèque · 5\"–6.5\"", { { true, 0, 105.0f, -2.40f, 2.00f }, { true, 0, 290.0f, 0.90f, 1.60f }, { true, 0, 2600.0f, -1.20f, 2.00f }, { true, 2, 9000.0f, -1.80f, 0.71f } } },
        { "bose-companion2", "Bose", "Companion 2 Series III", "monitor", "Multimédia bureau · DSP", { { true, 3, 72.0f, 0.00f, 0.71f }, { true, 0, 145.0f, -4.80f, 1.60f }, { true, 0, 520.0f, -1.60f, 1.50f }, { true, 0, 2100.0f, 2.60f, 1.80f }, { true, 2, 8500.0f, 2.00f, 0.71f } } },
        { "custom-flat-blank", "Universel", "Profil vierge (sur mesure)", "custom", "Casque ou Moniteur quelconque", { { true, 1, 90.0f, 0.00f, 0.71f }, { true, 0, 220.0f, 0.00f, 1.40f }, { true, 0, 650.0f, 0.00f, 1.40f }, { true, 0, 2000.0f, 0.00f, 1.60f }, { true, 0, 4800.0f, 0.00f, 2.20f }, { true, 2, 10000.0f, 0.00f, 0.71f } } },
    };
    return kProfiles;
}

inline const std::vector<BuiltinSimData>& getBuiltinSimulations() {
    static const std::vector<BuiltinSimData> kSims = {
        { "reference", "Linéaire", false, 0.00f, {  } },
        { "mixcube", "Mixcube", true, -1.50f, { { true, 3, 115.0f, 0.00f, 0.78f }, { true, 4, 8200.0f, 0.00f, 0.71f }, { true, 0, 1300.0f, 3.20f, 1.10f }, { true, 0, 3400.0f, -2.50f, 1.50f } } },
        { "smartphone", "Smartphone", true, -2.50f, { { true, 3, 320.0f, 0.00f, 0.90f }, { true, 4, 9500.0f, 0.00f, 0.71f }, { true, 0, 1900.0f, 4.50f, 1.40f }, { true, 0, 4200.0f, 2.00f, 1.80f } } },
        { "car", "Voiture", false, -4.00f, { { true, 1, 110.0f, 5.50f, 0.71f }, { true, 0, 320.0f, -2.80f, 1.20f }, { true, 0, 3600.0f, 2.20f, 1.50f }, { true, 2, 10000.0f, -1.50f, 0.71f } } },
        { "club", "Club / PA", false, -5.50f, { { true, 1, 95.0f, 6.50f, 0.75f }, { true, 0, 450.0f, -2.20f, 1.00f }, { true, 0, 2800.0f, 2.80f, 1.40f }, { true, 2, 9000.0f, 2.00f, 0.71f } } },
        { "hifi", "Hi-Fi", false, -2.80f, { { true, 1, 100.0f, 3.40f, 0.71f }, { true, 0, 620.0f, -1.20f, 1.10f }, { true, 2, 8500.0f, 2.40f, 0.71f } } },
        { "laptop", "Laptop", false, -1.80f, { { true, 3, 210.0f, 0.00f, 0.85f }, { true, 4, 11500.0f, 0.00f, 0.71f }, { true, 0, 1100.0f, 2.60f, 1.30f }, { true, 0, 3800.0f, 1.80f, 1.60f } } },
    };
    return kSims;
}
