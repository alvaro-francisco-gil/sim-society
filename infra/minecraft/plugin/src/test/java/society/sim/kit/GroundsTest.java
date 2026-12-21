package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

class GroundsTest {
  @Test
  void aBuildingsFootprintHoldsItsEdgesAndNothingBeyond() {
    List<int[]> campus = List.<int[]>of(new int[] { -10, -20, 10, 20 });
    assertTrue(Grounds.inBuilding(campus, -10, -20));
    assertTrue(Grounds.inBuilding(campus, 10, 20));
    assertTrue(Grounds.inBuilding(campus, 0, 0));
    assertFalse(Grounds.inBuilding(campus, 11, 0));
    assertFalse(Grounds.inBuilding(campus, 0, -21));
  }
}
