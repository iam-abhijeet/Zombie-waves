// Signaling for online co-op. Only used to introduce players; game data goes peer-to-peer (WebRTC).
//   {}    -> free PeerJS cloud (default)
//   {host:'your-server.example', port:443, path:'/', secure:true} -> your own PeerServer
//   null  -> multiplayer disabled (solo still works)
export const SIGNALING = {};
