package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class FoodTest {
  @Test
  void aDrainLowersTheBarButNeverBelowZero() {
    assertEquals(11, Food.drained(14, 3));
    assertEquals(0, Food.drained(2, 3));
  }
}
