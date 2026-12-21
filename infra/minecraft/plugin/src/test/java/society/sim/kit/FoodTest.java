package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class FoodTest {
  @Test
  void aDrainLowersTheBarButNeverBelowZero() {
    assertEquals(11, Food.drained(14, 3));
    assertEquals(0, Food.drained(2, 3));
  }

  @Test
  void aHeldBarKeepsSaturationSoItsDrumsticksDoNotShake() {
    org.junit.jupiter.api.Assertions.assertEquals(5f, Food.saturation(14));
    org.junit.jupiter.api.Assertions.assertEquals(3f, Food.saturation(3));
    org.junit.jupiter.api.Assertions.assertEquals(0f, Food.saturation(0));
  }
}
