import fs from 'fs';
import path from 'path';
import { BUILTIN_PROFILES, SIMULATION_PROFILES } from '../src/data/profiles.ts';
import type { FilterType } from '../src/types/audio.ts';

function filterTypeToInt(type: FilterType): number {
  switch (type) {
    case 'peaking':
      return 0;
    case 'lowshelf':
      return 1;
    case 'highshelf':
      return 2;
    case 'highpass':
      return 3;
    case 'lowpass':
      return 4;
    case 'notch':
      return 5;
    default:
      return 0;
  }
}

function escapeCpp(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, ' ');
}

function generateHeader(): string {
  const lines: string[] = [
    '// Auto-generated from src/data/profiles.ts — DO NOT EDIT MANUALLY',
    '// Run: npx tsx scripts/generate-vst3-profiles.ts',
    '#pragma once',
    '',
    '#include <vector>',
    '#include <string>',
    '',
    'struct BuiltinBandData {',
    '    bool enabled;',
    '    int type; // 0=PK, 1=LS, 2=HS, 3=HP, 4=LP, 5=NO',
    '    float freq;',
    '    float gainDb;',
    '    float q;',
    '};',
    '',
    'struct BuiltinProfileData {',
    '    const char* id;',
    '    const char* brand;',
    '    const char* model;',
    '    const char* category; // headphone | monitor | custom',
    '    const char* subtype;',
    '    std::vector<BuiltinBandData> bands;',
    '};',
    '',
    'struct BuiltinSimData {',
    '    const char* id;',
    '    const char* name;',
    '    bool mono;',
    '    float compensationGainDb;',
    '    std::vector<BuiltinBandData> bands;',
    '};',
    '',
    'inline const std::vector<BuiltinProfileData>& getBuiltinProfiles() {',
    '    static const std::vector<BuiltinProfileData> kProfiles = {',
  ];

  for (const p of BUILTIN_PROFILES) {
    const bandsStr = p.bands
      .map(
        (b) =>
          `{ ${b.enabled ? 'true' : 'false'}, ${filterTypeToInt(b.type)}, ${b.freq.toFixed(1)}f, ${b.gain.toFixed(2)}f, ${b.q.toFixed(2)}f }`
      )
      .join(', ');
    lines.push(
      `        { "${escapeCpp(p.id)}", "${escapeCpp(p.brand)}", "${escapeCpp(p.model)}", "${escapeCpp(p.category)}", "${escapeCpp(p.subtype)}", { ${bandsStr} } },`
    );
  }

  lines.push('    };');
  lines.push('    return kProfiles;');
  lines.push('}');
  lines.push('');
  lines.push('inline const std::vector<BuiltinSimData>& getBuiltinSimulations() {');
  lines.push('    static const std::vector<BuiltinSimData> kSims = {');

  for (const s of SIMULATION_PROFILES) {
    const bandsStr = s.bands
      .map(
        (b) =>
          `{ true, ${filterTypeToInt(b.type)}, ${b.freq.toFixed(1)}f, ${b.gain.toFixed(2)}f, ${b.q.toFixed(2)}f }`
      )
      .join(', ');
    lines.push(
      `        { "${escapeCpp(s.id)}", "${escapeCpp(s.shortName)}", ${s.mono ? 'true' : 'false'}, ${s.compensationGainDb.toFixed(2)}f, { ${bandsStr} } },`
    );
  }

  lines.push('    };');
  lines.push('    return kSims;');
  lines.push('}');
  lines.push('');

  return lines.join('\n');
}

const outHeaderPath = path.resolve('vst3/Source/ProfilesData.h');
fs.mkdirSync(path.dirname(outHeaderPath), { recursive: true });
fs.writeFileSync(outHeaderPath, generateHeader(), 'utf8');

const outPackPath = path.resolve('public/calibre-builtin-pack.json');
fs.mkdirSync(path.dirname(outPackPath), { recursive: true });
fs.writeFileSync(
  outPackPath,
  JSON.stringify(
    {
      format: 'calibre-full-pack',
      version: 1,
      exportedAt: new Date().toISOString(),
      builtinCount: BUILTIN_PROFILES.length,
      profiles: BUILTIN_PROFILES,
      simulations: SIMULATION_PROFILES,
    },
    null,
    2
  ),
  'utf8'
);

console.log(
  `Generated ${outHeaderPath} and ${outPackPath} (${BUILTIN_PROFILES.length} profiles, ${SIMULATION_PROFILES.length} simulations)`
);
