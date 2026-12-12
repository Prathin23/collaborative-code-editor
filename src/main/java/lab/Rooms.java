package lab;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.security.MessageDigest;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.data.redis.connection.*;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Component
public class Rooms extends TextWebSocketHandler implements MessageListener {
    private final Map<String,WebSocketSession> clients=new ConcurrentHashMap<>();
    private final JdbcTemplate db;
    private final StringRedisTemplate redis;
    private final ObjectMapper json;
    public Rooms(JdbcTemplate db,StringRedisTemplate redis,ObjectMapper json) {
        this.db=db;this.redis=redis;this.json=json;
    }

    static String room(String path) {
        String id=path.substring(path.lastIndexOf('/')+1);
        if(!id.matches("[a-zA-Z0-9_.-]{1,64}")) throw new IllegalArgumentException("Invalid room");
        return id;
    }

    String room(WebSocketSession client) { return room(client.getUri().getPath()); }

    private void send(WebSocketSession client,String content) {
        synchronized(client) {
            try { if(client.isOpen()) client.sendMessage(new TextMessage(content)); }
            catch(Exception e){ try{client.close();}catch(Exception ignored){} }
        }
    }

    @Override public void afterConnectionEstablished(WebSocketSession client) throws Exception {
        String id=room(client);
        // Subscribe first. Replay and live updates can overlap safely because Yjs updates are idempotent.
        clients.put(client.getId(),client);
        for(String data:db.queryForList("select data from edits where room=? order by seq",String.class,id))
            send(client,json.writeValueAsString(Map.of("type","edit","data",data)));
        send(client,"{\"type\":\"ready\"}");
        redis.convertAndSend("tandem:"+id,"{\"type\":\"join\"}");
    }

    @Override protected void handleTextMessage(WebSocketSession client,TextMessage message) throws Exception {
        var body=json.readTree(message.getPayload());
        String type=body.path("type").asText(), id=room(client);
        String data=body.path("data").asText();
        if(!Set.of("edit","presence").contains(type) || data.isBlank()) return;
        byte[] bytes=Base64.getDecoder().decode(data);
        if(type.equals("edit")){
            String hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
            db.update("insert into edits(room,digest,data) values(?,?,?) on conflict do nothing",id,hash,data);
        }
        redis.convertAndSend("tandem:"+id,json.writeValueAsString(Map.of("type",type,"data",data,"sender",client.getId())));
    }

    @Override public void onMessage(Message message,byte[] pattern) {
        String channel=new String(message.getChannel(),StandardCharsets.UTF_8);
        String payload=new String(message.getBody(),StandardCharsets.UTF_8);
        for(var client:clients.values())
            if(channel.equals("tandem:"+room(client))) send(client,payload);
    }

    @Override public void afterConnectionClosed(WebSocketSession client,CloseStatus status){
        clients.remove(client.getId());
    }
}
