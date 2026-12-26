import os
import sys
import time
import zipfile
from types import SimpleNamespace

from app import backup


async def test_a_dump_a_day_the_seven_newest_kept_and_the_pre_wipe_copy_left_alone(
    tmp_path, monkeypatch
):
    monkeypatch.setattr(backup, "DIR", tmp_path)
    monkeypatch.setattr(backup, "DATA", tmp_path / "data")
    note = tmp_path / "data" / "uploads" / "doc-1" / "original.txt"
    note.parent.mkdir(parents=True)
    note.write_text("my notes")
    monkeypatch.setattr(backup.shutil, "which", lambda name: "pg_dump")
    keep_me = tmp_path / "tutor-before-wipe-20261207.dump"
    keep_me.write_bytes(b"x")
    for day in range(8):  # eight old daily dumps, the newest two days old
        p = tmp_path / f"tutor-2026110{day}-0900.dump"
        p.write_bytes(b"x")
        os.utime(p, (time.time() - (10 - day) * 86400,) * 2)
        backup.files_of(p).write_bytes(b"x")

    # A real program, started the way the app starts pg_dump: faking the start hid that it could
    # not work on Windows at all.
    real_run = backup.subprocess.run

    def run(command, **kw):
        target = command[command.index("-f") + 1]
        write = "import sys; open(sys.argv[1], 'wb').write(b'x')"
        return real_run([sys.executable, "-c", write, target], **kw)

    monkeypatch.setattr(backup.subprocess, "run", run)
    name = await backup.backup_once()
    assert name and name.startswith("tutor-2")
    assert len(backup._dumps()) == 7 and keep_me.exists()
    with zipfile.ZipFile(backup.files_of(tmp_path / name)) as z:
        assert z.read("uploads/doc-1/original.txt") == b"my notes"
    zips = {p.name for p in tmp_path.glob("*-files.zip")}
    assert zips == {backup.files_of(d).name for d in backup._dumps()}  # old ones went together
    assert await backup.backup_once() is None  # the newest is under a day old


async def test_a_failed_zip_keeps_the_dump_and_leaves_no_half_zip(tmp_path, monkeypatch):
    monkeypatch.setattr(backup, "DIR", tmp_path)
    monkeypatch.setattr(backup, "DATA", tmp_path / "data")
    monkeypatch.setattr(backup.shutil, "which", lambda name: "pg_dump")

    def run(command, **kw):
        open(command[command.index("-f") + 1], "wb").close()
        return SimpleNamespace(returncode=0)

    def full(self, target):
        raise OSError("disk full")

    monkeypatch.setattr(backup.subprocess, "run", run)
    monkeypatch.setattr(backup.Path, "replace", full)
    name = await backup.backup_once()
    assert name and [p.name for p in tmp_path.iterdir()] == [name]
