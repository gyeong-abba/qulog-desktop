// 명함 사진을 받아 Claude로 항목을 뽑아 돌려주는 함수. 요청·응답 형식은 handler.ts 참고.
import { handle } from "./handler.ts";

Deno.serve(handle);
