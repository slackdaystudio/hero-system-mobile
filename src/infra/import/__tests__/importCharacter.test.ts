// Copyright 2018-Present Philip J. Guinchard
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//    http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import {readFileSync} from 'fs';
import {join} from 'path';
import {createBetterSqlite3Database} from '../../persistence/driver/betterSqlite3Database';
import {createRepositories, type Repositories} from '../../persistence/repositories';
import {FileImageStore} from '../../files/fileImageStore';
import {inMemoryFileSystem} from '../../files/fileSystem';
import {decodeCharacterXml} from '../decodeCharacterXml';
import {parseHdc} from '../hdcParser';
import {characterId, importHdc} from '../importCharacter';
import manifest from '../../../core/hero/__tests__/fixtures/manifest.json';

const RAW_DIR = join(__dirname, '../../../../fixtures/characters');
const bytesOf = (source: string): Uint8Array => new Uint8Array(readFileSync(join(RAW_DIR, source)));

const setup = (): Repositories => {
    const fs = inMemoryFileSystem();
    let n = 0;
    return createRepositories(createBetterSqlite3Database(), new FileImageStore(fs, '/images', () => `p${n++}`), () => '2026-01-01T00:00:00.000Z');
};

const portraitSource = (): string => {
    for (const entry of manifest as Array<{source: string}>) {
        const parsed = parseHdc(decodeCharacterXml(bytesOf(entry.source))) as {image?: unknown};
        if (parsed.image !== undefined) {
            return entry.source;
        }
    }
    throw new Error('no portrait fixture found');
};

describe('importHdc', () => {
    it('derives a safe .hsmc id from the file name', () => {
        expect(characterId('Defensor.hdc')).toBe('Defensor.hsmc');
        expect(characterId('My Guy (v2).xml')).toBe('My_Guy_v2.hsmc');
        expect(characterId('...')).toBe('character.hsmc');
    });

    it('falls back to the character name when the file name leaves nothing usable', () => {
        expect(characterId('李小龍.hdc', 'Bruce')).toBe('Bruce.hsmc');
        expect(characterId('', 'Brick')).toBe('Brick.hsmc');
        // The file name still wins when it has anything in it: re-importing keeps its id.
        expect(characterId('Defensor.hdc', 'Someone Else')).toBe('Defensor.hsmc');
        expect(characterId('李小龍.hdc', '李小龍')).toBe('character.hsmc');
    });

    it('imports a .hdc into the library as a processed character', async () => {
        const repos = setup();

        const result = await importHdc(bytesOf('Defensor.hdc'), 'Defensor.hdc', repos);
        expect(result).toEqual({id: 'Defensor.hsmc', name: 'Defensor'});

        const saved = await repos.characters.get('Defensor.hsmc');
        expect(saved?.name).toBe('Defensor');
        expect(saved?.edition).toBe('6E');
        // Stored document is the engine output (flat characteristic array with shortNames).
        const characteristics = (saved?.document.characteristics ?? []) as Array<{shortName?: string}>;
        expect(Array.isArray(characteristics)).toBe(true);
        expect(typeof characteristics[0]?.shortName).toBe('string');
        expect(saved?.document).not.toHaveProperty('portrait');
        expect(saved?.document).not.toHaveProperty('image');
        // The declared point config is preserved past the engine (which drops it) so the sheet can
        // show the character's build total and campaign tier.
        expect(saved?.document.basicConfiguration).toMatchObject({basePoints: 200, disadPoints: 150, experience: 0});
    });

    it('re-importing the same file updates in place (upsert), not duplicates', async () => {
        const repos = setup();

        await importHdc(bytesOf('Defensor.hdc'), 'Defensor.hdc', repos);
        await importHdc(bytesOf('Defensor.hdc'), 'Defensor.hdc', repos);

        expect(await repos.characters.list()).toHaveLength(1);
    });

    it('lifts an embedded portrait to the image store', async () => {
        const repos = setup();
        const source = portraitSource();

        const result = await importHdc(bytesOf(source), source, repos);

        const saved = await repos.characters.get(result.id);
        expect(saved?.portraitUri).toMatch(/^file:\/\/\/images\//);
    });

    // A field report (iPad): every import replaced the same character. Ids come from the file name,
    // so two files whose names reduce to the same id used to collide silently.
    describe('an id already held by a different character', () => {
        const other = 'Bridget.hdc';

        it('is not replaced silently — the second import lands as a copy by default', async () => {
            const repos = setup();

            const first = await importHdc(bytesOf('Defensor.hdc'), 'character.hdc', repos);
            const second = await importHdc(bytesOf(other), 'character.hdc', repos);

            expect(first.id).toBe('character.hsmc');
            expect(second.id).toBe('character-2.hsmc');
            expect(second.name).not.toBe(first.name);
            expect((await repos.characters.list()).map((entry) => entry.id).sort()).toEqual(['character-2.hsmc', 'character.hsmc']);
            expect((await repos.characters.get('character.hsmc'))?.name).toBe('Defensor');
        });

        it('asks, naming both, and honours replace and cancel', async () => {
            const repos = setup();
            await importHdc(bytesOf('Defensor.hdc'), 'character.hdc', repos);
            const asked: Array<[string, string]> = [];

            const cancelled = await importHdc(bytesOf(other), 'character.hdc', repos, {
                resolveConflict: async (existing, incoming) => {
                    asked.push([existing.name, incoming.name]);
                    return 'cancel';
                },
            });
            expect(cancelled).toBeNull();
            expect(asked).toHaveLength(1);
            expect(asked[0][0]).toBe('Defensor');
            expect((await repos.characters.get('character.hsmc'))?.name).toBe('Defensor');

            const replaced = await importHdc(bytesOf(other), 'character.hdc', repos, {resolveConflict: async () => 'replace'});
            expect(replaced?.id).toBe('character.hsmc');
            expect(await repos.characters.list()).toHaveLength(1);
            expect((await repos.characters.get('character.hsmc'))?.name).toBe(asked[0][1]);
        });

        it('asks before replacing a generated or authored character, even with the same name', async () => {
            const repos = setup();
            await importHdc(bytesOf('Defensor.hdc'), 'Defensor.hdc', repos);
            const saved = await repos.characters.get('Defensor.hsmc');
            await repos.characters.save({...(saved as NonNullable<typeof saved>), portrait: undefined, origin: 'authored'});
            const resolveConflict = jest.fn(async () => 'copy' as const);

            const result = await importHdc(bytesOf('Defensor.hdc'), 'Defensor.hdc', repos, {resolveConflict});

            expect(resolveConflict).toHaveBeenCalledTimes(1);
            expect(result).toEqual({id: 'Defensor-2.hsmc', name: 'Defensor (2)'});
            expect((await repos.characters.get('Defensor.hsmc'))?.origin).toBe('authored');
        });

        it('re-importing the same character still updates it without asking', async () => {
            const repos = setup();
            const resolveConflict = jest.fn(async () => 'cancel' as const);

            await importHdc(bytesOf('Defensor.hdc'), 'Defensor.hdc', repos, {resolveConflict});
            const again = await importHdc(bytesOf('Defensor.hdc'), 'Defensor.hdc', repos, {resolveConflict});

            expect(resolveConflict).not.toHaveBeenCalled();
            expect(again).toEqual({id: 'Defensor.hsmc', name: 'Defensor'});
            expect(await repos.characters.list()).toHaveLength(1);
        });
    });
});
