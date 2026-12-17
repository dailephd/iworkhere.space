import hashlib
import io
import json
import shutil
import sys
import tarfile
from pathlib import Path, PurePosixPath


SOURCE_SHA = 'a094019f52f50e8ccc52cfcd3844454fd6d0e6c1eed6bb00a9f37221f60dbed2'
RELINK_SHA = 'fad6054f0ca7099ead76f6de45d57006aef4b70029b2b9fdc2587ba71b1e49d4'
MANIFEST_SHA = '745363c7539cb7d06ae11879aea9960852ff72e1cc2a76689adc31849b53d4d9'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def members(archive):
    seen = set()
    result = {}
    for member in archive:
        name = member.name
        path = PurePosixPath(name)
        folded = name.casefold()
        if (path.is_absolute() or name != path.as_posix() or '..' in path.parts
                or any(ord(char) < 32 or char in '\\:' for char in name)
                or any(part.endswith(('.', ' ')) for part in path.parts)
                or not (member.isfile() or member.isdir()) or folded in seen
                or getattr(member, 'sparse', None)):
            raise ValueError('unsafe or duplicate member: ' + name)
        seen.add(folded)
        result[name] = member
    file_names = {name for name, entry in result.items() if entry.isfile()}
    for name in result:
        if any(parent.as_posix() in file_names for parent in PurePosixPath(name).parents):
            raise ValueError('file/prefix conflict: ' + name)
    return result


def contents(archive, entry):
    with archive.extractfile(entry) as source:
        return source.read()


def extract(archive, entry, destination):
    if entry.isdir():
        destination.mkdir(parents=True, exist_ok=True)
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    with archive.extractfile(entry) as source, destination.open('xb') as target:
        shutil.copyfileobj(source, target)
    destination.chmod(entry.mode & 0o777)


def main():
    source_path, relink_path, manifest_path = map(Path, sys.argv[1:4])
    source_bytes = source_path.read_bytes()
    relink_bytes = relink_path.read_bytes()
    manifest_bytes = manifest_path.read_bytes()
    if (digest(source_bytes), digest(relink_bytes), digest(manifest_bytes)) != (SOURCE_SHA, RELINK_SHA, MANIFEST_SHA):
        raise ValueError('archive or manifest digest mismatch')
    destination = Path(sys.argv[4]) if len(sys.argv) == 5 else None
    manifest = json.loads(manifest_bytes)
    with tarfile.open(fileobj=io.BytesIO(source_bytes)) as source, tarfile.open(fileobj=io.BytesIO(relink_bytes)) as relink:
        source_members = members(source)
        relink_members = members(relink)
        if sorted(source_members) != sorted(record['path'] for record in manifest['member']):
            raise ValueError('source archive membership mismatch')
        if sorted(relink_members) != sorted(name.rstrip('/') for name in manifest['relinkMembers']):
            raise ValueError('relink archive membership mismatch')
        for record in manifest['member']:
            entry = source_members[record['path']]
            if not entry.isfile() or entry.size != record['bytes'] or digest(contents(source, entry)) != record['sha256']:
                raise ValueError('invalid source member: ' + entry.name)
            print(f'source {entry.name} {entry.size} {record["sha256"]}')
        for entry in relink_members.values():
            print(f'relink {entry.name} {entry.size} {digest(contents(relink, entry)) if entry.isfile() else "directory"}')
        if contents(source, source_members['artifacts/relink-inputs.tar.gz']) != relink_bytes:
            raise ValueError('nested final relink archive differs from the standalone copy')

        for path in [name for name in source_members if name.endswith(('.tar.gz', '.tar.xz'))]:
            with tarfile.open(fileobj=io.BytesIO(contents(source, source_members[path]))) as nested:
                nested_members = members(nested)
                print(f'nested {path} {len(nested_members)} regular files and directories')
                if path == 'sources/lame-3.100.tar.gz':
                    if {PurePosixPath(name).parts[0] for name in nested_members} != {'lame-3.100'}:
                        raise ValueError('unexpected LAME source root')
                    if destination:
                        for entry in nested_members.values():
                            extract(nested, entry, destination / entry.name)
                if path.startswith('sources/emscripten-'):
                    for suffix in ('/system/lib/libc/musl/COPYRIGHT', '/system/lib/compiler-rt/LICENSE.TXT', '/system/lib/dlmalloc.c'):
                        match = [entry for name, entry in nested_members.items() if name.endswith(suffix)]
                        if len(match) != 1 or not match[0].isfile():
                            raise ValueError('missing Emscripten notice source: ' + suffix)
                        print(f'notice {suffix} {digest(contents(nested, match[0]))}')
        if destination:
            for name in ('build/binding.js', 'evidence/retry2-lame-configure-argv.txt', 'evidence/retry2-ffmpeg-link-argv.txt', 'experiment/verify.mjs'):
                extract(source, source_members[name], destination / 'source' / name)
            for entry in relink_members.values():
                extract(relink, entry, destination / 'final-objects' / entry.name)


if __name__ == '__main__':
    main()
