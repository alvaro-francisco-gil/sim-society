package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class HerdsTest {
  private static Herds.Beast cow(double x, boolean grown, boolean due) { return new Herds.Beast("COW", x, 64, 0, grown, due); }

  @Test
  void twoGrownOnesNearEachOtherHaveYoung() {
    assertEquals(1, Herds.pairs(List.of(cow(0, true, true), cow(5, true, true))).size());
    assertEquals(1, Herds.pairs(List.of(cow(0, true, true), cow(5, true, true), cow(6, true, true))).size());
  }

  @Test
  void aLoneOneACalfAnotherKindOrOneThatJustBoreDoesNot() {
    assertEquals(0, Herds.pairs(List.of(cow(0, true, true))).size());
    assertEquals(0, Herds.pairs(List.of(cow(0, true, true), cow(17, true, true))).size());
    assertEquals(0, Herds.pairs(List.of(cow(0, true, true), cow(5, false, true))).size());
    assertEquals(0, Herds.pairs(List.of(cow(0, true, true), cow(5, true, false))).size());
    assertEquals(0, Herds.pairs(List.of(cow(0, true, true), new Herds.Beast("PIG", 5, 64, 0, true, true))).size());
  }

  @Test
  void theLandFeedsOnlySoMany() {
    List<Herds.Beast> herd = new ArrayList<>();
    for (int i = 0; i < Herds.FULL - 1; i++) herd.add(cow(i, true, true));
    assertEquals(1, Herds.pairs(herd).size());
    herd.add(cow(9, true, true));
    assertEquals(0, Herds.pairs(herd).size());
  }
}
