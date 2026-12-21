package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

class HudTest {
  @Test
  void aSecondBookInTheInventoryIsAnExtra() {
    assertEquals(List.of(5), Hud.extras(Arrays.asList("book", "compass", null, null, null, "book"), List.of()));
  }

  @Test
  void aBookOnTheCursorOrCraftingGridMakesEveryInventoryCopyAnExtra() {
    assertEquals(List.of(0), Hud.extras(Arrays.asList("book", "compass"), Arrays.asList("book", null)));
  }

  @Test
  void oneOfEachIsNoExtra() {
    assertEquals(List.of(), Hud.extras(Arrays.asList("book", "compass", null), Arrays.asList((String) null)));
  }
}
