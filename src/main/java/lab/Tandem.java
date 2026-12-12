package lab;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.*;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

@SpringBootApplication
@EnableWebSocket
public class Tandem implements WebSocketConfigurer {
    private final Rooms rooms;
    public Tandem(Rooms rooms) { this.rooms=rooms; }
    public static void main(String[] args) {SpringApplication.run(Tandem.class,args);}

    @Override public void registerWebSocketHandlers(WebSocketHandlerRegistry registry){
        registry.addHandler(rooms,"/ws/*");
    }
    @Bean ServletServerContainerFactoryBean buffer(){
        var config=new ServletServerContainerFactoryBean();
        config.setMaxTextMessageBufferSize(4*1024*1024);
        return config;
    }
    @Bean RedisMessageListenerContainer messages(RedisConnectionFactory connection){
        var listener=new RedisMessageListenerContainer();
        listener.setConnectionFactory(connection);
        listener.addMessageListener(rooms,new PatternTopic("tandem:*"));
        return listener;
    }
}
