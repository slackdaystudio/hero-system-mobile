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

import {filePathFromUri, nameFromUri} from '../fileUri';

describe('filePathFromUri', () => {
    it('strips the file:// scheme', () => {
        expect(filePathFromUri('file:///data/user/0/com.herogmtools/cache/Defensor.hdc')).toBe('/data/user/0/com.herogmtools/cache/Defensor.hdc');
    });

    it('percent-decodes a filename with a space (the "Jay Kwon" bug)', () => {
        expect(filePathFromUri('file:///data/user/0/com.herogmtools/cache/Jay%20Kwon.hdc')).toBe('/data/user/0/com.herogmtools/cache/Jay Kwon.hdc');
    });

    it('decodes other escaped characters (parens, accents)', () => {
        expect(filePathFromUri('file:///cache/Mark%20-%20Li%20(v5a).hdc')).toBe('/cache/Mark - Li (v5a).hdc');
        expect(filePathFromUri('file:///cache/Andr%C3%A9.hdc')).toBe('/cache/André.hdc');
    });

    it('leaves an already-plain path untouched', () => {
        expect(filePathFromUri('/already/a/plain/path.hdc')).toBe('/already/a/plain/path.hdc');
    });

    it('falls back to the raw path on a malformed escape rather than throwing', () => {
        expect(filePathFromUri('file:///cache/100%.hdc')).toBe('/cache/100%.hdc');
    });
});

describe('nameFromUri — the picker reported no name', () => {
    it('takes the decoded last segment', () => {
        expect(nameFromUri('file:///private/var/mobile/Containers/Data/tmp/Inbox/Jay%20Kwon.hdc')).toBe('Jay Kwon.hdc');
        expect(nameFromUri('file:///tmp/%E6%9D%8E%E5%B0%8F%E9%BE%8D.hdc')).toBe('李小龍.hdc');
        expect(nameFromUri('content://com.android.providers.downloads.documents/document/msf%3A42')).toBe('msf:42');
    });

    it('ignores a query, a fragment and a trailing slash', () => {
        expect(nameFromUri('file:///tmp/Brick.hdc?x=1#y')).toBe('Brick.hdc');
        expect(nameFromUri('file:///tmp/Brick.hdc/')).toBe('Brick.hdc');
    });

    it('is null when there is no name to take', () => {
        expect(nameFromUri('')).toBeNull();
        expect(nameFromUri('file://')).toBeNull();
    });

    it('keeps a malformed escape raw rather than throwing', () => {
        expect(nameFromUri('file:///tmp/100%.hdc')).toBe('100%.hdc');
    });
});
