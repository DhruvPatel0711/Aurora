import os
import sys
import time

from app import backup


async def test_a_dump_a_day_the_seven_newest_kept_and_the_pre_wipe_copy_left_alone(
    tmp_path, monkeypatch
):
    monkeypatch.setattr(backup, "DIR", tmp_path)
    monkeypatch.setattr(backup.shutil, "which", lambda name: "pg_dump")
    keep_me = tmp_path / "tutor-before-wipe-20261207.dump"
    keep_me.write_bytes(b"x")
    for day in range(8):  # eight old daily dumps, the newest two days old
        p = tmp_path / f"tutor-2026110{day}-0900.dump"
        p.write_bytes(b"x")
        os.utime(p, (time.time() - (10 - day) * 86400,) * 2)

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
    assert await backup.backup_once() is None  # the newest is under a day old
