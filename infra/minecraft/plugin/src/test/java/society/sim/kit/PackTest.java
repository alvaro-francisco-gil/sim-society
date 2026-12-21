package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.Test;

class PackTest {
  static Map<String, byte[]> entries(byte[] zip) throws Exception {
    Map<String, byte[]> out = new HashMap<>();
    try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(zip))) {
      for (ZipEntry e; (e = z.getNextEntry()) != null; ) out.put(e.getName(), z.readAllBytes());
    }
    return out;
  }

  @Test
  void holdsEachLinesFontAndTheSkinsItReplaces() throws Exception {
    byte[] png = {1, 2, 3};
    Map<String, byte[]> plain = entries(Pack.build(Map.of())), skinned = entries(Pack.build(Map.of("wide/noor", png)));
    for (int i = 0; i < Panel.LINES; i++) assertTrue(plain.containsKey("assets/simkit/font/hud" + i + ".json"));
    assertTrue(plain.keySet().stream().noneMatch(k -> k.startsWith("assets/minecraft/textures/entity/player/")));
    assertArrayEquals(png, skinned.get("assets/minecraft/textures/entity/player/wide/noor.png"));
    assertEquals(plain.size() + 1, skinned.size());
  }

  @Test
  void isTheSameBytesEveryBuildSoTheClientKeepsItsCopy() {
    assertArrayEquals(Pack.build(Map.of()), Pack.build(Map.of()));
  }
}
