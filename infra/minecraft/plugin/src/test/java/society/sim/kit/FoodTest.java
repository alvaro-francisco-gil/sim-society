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
  void starvingHurtsOnceInSoLongAndNotAsItBegins() {
    org.junit.jupiter.api.Assertions.assertFalse(Food.due(null, 100_000, 60_000));
    org.junit.jupiter.api.Assertions.assertFalse(Food.due(100_000L, 104_000, 60_000));
    org.junit.jupiter.api.Assertions.assertTrue(Food.due(100_000L, 160_000, 60_000));
  }

  @Test
  void aCowGivesMilkOnceADay() {
    org.junit.jupiter.api.Assertions.assertTrue(Food.givesMilk(null, 5));
    org.junit.jupiter.api.Assertions.assertFalse(Food.givesMilk(1000L, 24_999));
    org.junit.jupiter.api.Assertions.assertTrue(Food.givesMilk(1000L, 25_000));
  }

  @Test
  void theFedMendAndTheHungryDoNot() {
    org.junit.jupiter.api.Assertions.assertFalse(Food.mends(6));
    org.junit.jupiter.api.Assertions.assertTrue(Food.mends(7));
    org.junit.jupiter.api.Assertions.assertTrue(Food.mends(17));
    org.junit.jupiter.api.Assertions.assertFalse(Food.mends(18));
  }

  @Test
  void aHeldBarKeepsSaturationSoItsDrumsticksDoNotShake() {
    org.junit.jupiter.api.Assertions.assertEquals(5f, Food.saturation(14));
    org.junit.jupiter.api.Assertions.assertEquals(3f, Food.saturation(3));
    org.junit.jupiter.api.Assertions.assertEquals(0f, Food.saturation(0));
  }
}
