package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class OffsetsTest {
  @TempDir Path dir;

  @Test
  void keepsEachPersonsOffsetsAcrossInstances() throws Exception {
    Path file = dir.resolve("SimKit/hud.json");
    Offsets a = new Offsets(file);
    assertEquals(new Offsets.Of(Panel.LEFT, Panel.RIGHT), a.get("Ana"));
    a.put("Ana", new Offsets.Of(335, 335));
    a.put("Tomas", new Offsets.Of(180, 2000));
    Offsets b = new Offsets(file);
    assertEquals(new Offsets.Of(335, 335), b.get("Ana"));
    assertEquals(new Offsets.Of(180, Offsets.MAX), b.get("Tomas"));
    assertEquals(new Offsets.Of(Panel.LEFT, Panel.RIGHT), b.get("Nobody"));
  }

  @Test
  void readsAFileEditedByHandAndFallsBackOnABrokenOne() throws Exception {
    Path file = dir.resolve("hud.json");
    Files.writeString(file, "{\"Ana\": {\"left\": 300}}");
    assertEquals(new Offsets.Of(300, Panel.RIGHT), new Offsets(file).get("Ana"));
    Files.writeString(file, "not json");
    assertEquals(new Offsets.Of(Panel.LEFT, Panel.RIGHT), new Offsets(file).get("Ana"));
  }
}
