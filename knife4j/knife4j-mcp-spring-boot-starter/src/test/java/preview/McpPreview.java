package preview;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;

@SpringBootConfiguration
@EnableAutoConfiguration
public class McpPreview {
  public static void main(String[] args) {
    SpringApplication.run(McpPreview.class, args);
  }
}
