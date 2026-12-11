import { ENV } from './config/env';
import http from 'http';
import app from '../src/app';
import { initSocket } from "./sockets/socket";


const PORT = process.env.PORT || 5001;

const server = http.createServer(app);


server.keepAliveTimeout = 5_000;
server.headersTimeout = 10_000;   
server.requestTimeout = 20_000;   


initSocket(server);

server.listen(PORT, () => {
  console.log(`🚀 Server is running in ${ENV.NODE_ENV} mode on port ${PORT}`);
});