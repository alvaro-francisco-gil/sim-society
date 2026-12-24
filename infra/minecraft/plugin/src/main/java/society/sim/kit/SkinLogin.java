package society.sim.kit;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * A role's skin gives its holder another UUID at login (src/world/minecraft/skins.ts), but the server's allow-list
 * holds names under the UUID an offline server gives them. The holder is on it when that UUID is.
 */
final class SkinLogin {
  private SkinLogin() {}

  /** The UUID an offline server gives a name. */
  static UUID offline(String name) {
    return UUID.nameUUIDFromBytes(("OfflinePlayer:" + name).getBytes(StandardCharsets.UTF_8));
  }

  /** Whether a login the allow-list refused is a skin wearer whose own name is on it. */
  static boolean admit(String name, Map<String, UUID> profiles, Set<UUID> allowed) {
    return profiles.containsKey(name) && allowed.contains(offline(name));
  }
}
