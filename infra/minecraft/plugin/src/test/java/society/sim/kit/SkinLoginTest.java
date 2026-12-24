package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SkinLoginTest {
  private final Map<String, UUID> profiles = Map.of("Tomas", UUID.fromString("648f3e72-52a2-3746-b92a-b323901d6a50"));

  @Test
  void offlineUuidMatchesTheServers() {
    assertEquals(UUID.fromString("c55f5276-9794-3aa9-bb04-9ebc88097d07"), SkinLogin.offline("Tomas"));
  }

  @Test
  void admitsAWearerWhoseNameIsAllowed() {
    assertTrue(SkinLogin.admit("Tomas", profiles, Set.of(SkinLogin.offline("Tomas"))));
  }

  @Test
  void refusesAWearerNotAllowedAndAnyoneWithoutASkin() {
    assertFalse(SkinLogin.admit("Tomas", profiles, Set.of(SkinLogin.offline("Ana"))));
    assertFalse(SkinLogin.admit("Ana", profiles, Set.of(SkinLogin.offline("Ana"))));
  }
}
