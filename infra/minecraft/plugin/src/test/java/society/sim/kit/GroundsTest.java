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

  @Test
  void aPadIsItsSlotsAndNotTheBlocksUnderOrBesideThem() {
    List<int[]> pads = List.<int[]>of(new int[] { 0, 281, 5, 8, 281, 5 });
    assertTrue(Grounds.onPad(pads, 0, 281, 5));
    assertTrue(Grounds.onPad(pads, 8, 281, 5));
    assertFalse(Grounds.onPad(pads, 9, 281, 5));
    assertFalse(Grounds.onPad(pads, 4, 280, 5));
    assertFalse(Grounds.onPad(pads, 4, 64, 5));
    assertFalse(Grounds.onPad(pads, 4, 281, 6));
  }

  @Test
  void aroundAPadAreItsGroundItsWallsAndNothingOfTheCampusBelow() {
    List<int[]> pads = List.<int[]>of(new int[] { 0, 281, 5, 8, 281, 5 });
    assertTrue(Grounds.aroundPad(pads, 4, 280, 7), "the grass one stands on");
    assertTrue(Grounds.aroundPad(pads, 0, 278, 5), "the barrels");
    assertTrue(Grounds.aroundPad(pads, -3, 289, 1), "a wall's corner");
    assertTrue(Grounds.aroundPad(pads, 11, 281, 9), "the wall across");
    assertFalse(Grounds.aroundPad(pads, 4, 64, 5), "the campus");
    assertFalse(Grounds.aroundPad(pads, 12, 281, 5), "beyond it");
  }
}
