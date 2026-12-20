package society.sim.kit;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * Where each person put their panels (/hud left, /hud right), kept across runs in hud.json in the plugin's folder:
 * SIM_HOME/minecraft/plugins/SimKit, which a restore, a reset or a restart of the server leaves alone. The file is
 * read at each join, so it can be edited while the server runs: {"Name": {"left": 335, "right": 335}}.
 */
final class Offsets {
  record Of(int left, int right) {}

  static final int MAX = 1000;
  private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
  private final Path file;

  Offsets(Path file) { this.file = file; }

  static int clamp(int px) { return Math.max(0, Math.min(MAX, px)); }

  /** A person's offsets, the defaults (Panel.LEFT, Panel.RIGHT) for any not saved. */
  Of get(String name) {
    JsonObject p = read().getAsJsonObject(name);
    return new Of(p != null && p.has("left") ? clamp(p.get("left").getAsInt()) : Panel.LEFT,
      p != null && p.has("right") ? clamp(p.get("right").getAsInt()) : Panel.RIGHT);
  }

  /** Saves a person's offsets, keeping everyone else's. */
  void put(String name, Of o) throws IOException {
    JsonObject all = read();
    JsonObject p = new JsonObject();
    p.addProperty("left", clamp(o.left()));
    p.addProperty("right", clamp(o.right()));
    all.add(name, p);
    Files.createDirectories(file.getParent());
    Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
    Files.writeString(tmp, GSON.toJson(all) + "\n", StandardCharsets.UTF_8);
    Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
  }

  /** The file's contents; nothing when it is missing or unreadable, so everyone gets the defaults. */
  private JsonObject read() {
    try {
      if (!Files.exists(file)) return new JsonObject();
      return JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8)).getAsJsonObject();
    } catch (IOException | RuntimeException e) {
      return new JsonObject();
    }
  }
}
