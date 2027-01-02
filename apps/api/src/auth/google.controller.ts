import { Body, Controller, ForbiddenException, Get, HttpCode, Inject, Post, Delete, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { InviteKey, TypedPassword } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { AuthService } from './auth.service';
import { CurrentUser, Public, type AuthedRequest } from './session.guard';
import { COOKIE_PREFIX, SESSION_COOKIE, SessionService, type SessionUser } from './session.service';
import { CHALLENGE_COOKIE, PasskeyLimit } from './auth.controller';
import { googleIdentity } from './google-identity';

const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const pattern=/^[A-Za-z0-9_-]{43}$/;
const COOKIE=`${COOKIE_PREFIX}_google_flow`;
const Proof=z.object({password:TypedPassword.optional(), response:z.looseObject({id:z.string()}).optional()});
const Start=Proof.extend({mode:z.enum(['login','join','link']),key:InviteKey.optional()});
const denied=()=>new ForbiddenException({code:'forbidden',message:'Google sign-in could not be completed. Check your account or invite, then try again.'});
const ttl=5*60_000;

@Controller('auth/google')
export class GoogleController {
  constructor(@Inject(CONFIG) private readonly cfg:Config,@Inject(DB) private readonly db:Db,private readonly auth:AuthService,private readonly sessions:SessionService) {}
  private get enabled(){return !!(this.cfg.GOOGLE_LOGIN_CLIENT_ID && this.cfg.GOOGLE_LOGIN_CLIENT_SECRET);}
  private get redirect(){return this.cfg.WEB_ORIGIN+'/api/v1/auth/google/callback';}
  @Get('settings')
  async settings(@CurrentUser() u:SessionUser) {
    return { enabled:this.enabled, linked:(await this.db.$count(schema.googleIdentities,eq(schema.googleIdentities.userId,u.id)))>0 };
  }
  private async proof(u:SessionUser,req:AuthedRequest,body:z.infer<typeof Proof>) {
    if(body.password!==undefined){if(await this.auth.isPasswordOf(u.id,body.password)) return; throw denied();}
    if(body.response && await this.auth.verifyLogin(req.cookies?.[CHALLENGE_COOKIE],body.response as unknown as AuthenticationResponseJSON)===u.id) return;
    throw denied();
  }
  @Public() @PasskeyLimit() @Post('start') @HttpCode(200)
  async start(@Req() req:AuthedRequest,@CurrentUser() u:SessionUser|undefined,@Body(new ZodPipe(Start)) body:z.infer<typeof Start>,@Res({passthrough:true}) res:Response) {
    if(!this.enabled || (body.mode==='link')!==!!u || (body.mode==='join')!==!!body.key) throw denied();
    if(u){await this.proof(u,req,body); if(await this.db.$count(schema.googleIdentities,eq(schema.googleIdentities.userId,u.id))) throw denied();}
    const state=token(), browser=token(), nonce=token(), verifier=token();
    await this.db.transaction(async tx=>{
      const flows=schema.googleLoginFlows;
      await tx.delete(flows).where(lt(flows.expiresAt,new Date()));
      const old=req.cookies?.[COOKIE];
      if(typeof old==='string' && pattern.test(old)) await tx.delete(flows).where(eq(flows.browserHash,hash(old)));
      await tx.insert(flows).values({stateHash:hash(state),browserHash:hash(browser),nonce,verifier,mode:body.mode,inviteHash:body.key?hash(body.key):null,userId:u?.id,sessionHash:u?hash(req.cookies[SESSION_COOKIE]):null,expiresAt:new Date(Date.now()+ttl)});
    });
    res.setHeader('Cache-Control','no-store');
    res.cookie(COOKIE,browser,{httpOnly:true,secure:true,sameSite:'lax',path:'/api/v1/auth/google',maxAge:ttl});
    const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search=new URLSearchParams({client_id:this.cfg.GOOGLE_LOGIN_CLIENT_ID!,redirect_uri:this.redirect,response_type:'code',scope:'openid email profile',state,nonce,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',prompt:'select_account'}).toString();
    return {url:url.toString()};
  }
  @Public() @PasskeyLimit() @Get('callback')
  async callback(@Req() req:AuthedRequest,@CurrentUser() u:SessionUser|undefined,@Query('state') state:unknown,@Query('code') code:unknown,@Res() res:Response) {
    const browser=req.cookies?.[COOKIE];
    res.setHeader('Cache-Control','no-store');
    let destination=u?'/settings/account?google=failed':'/login?google=failed';
    try {
      if(!this.enabled || typeof state!=='string'||!pattern.test(state)||typeof browser!=='string'||!pattern.test(browser)) throw denied();
      const flows=schema.googleLoginFlows;
      const [flow]=await this.db.delete(flows).where(and(eq(flows.stateHash,hash(state)),eq(flows.browserHash,hash(browser)),gt(flows.expiresAt,new Date()))).returning();
      if(!flow) throw denied();
      res.clearCookie(COOKIE,{path:'/api/v1/auth/google',secure:true,sameSite:'lax'});
      if(typeof code!=='string'||!code||code.length>2048 || (flow.mode==='link' ? (!u||u.id!==flow.userId||hash(req.cookies[SESSION_COOKIE])!==flow.sessionHash) : !!u)) throw denied();
      const identity=await googleIdentity(this.cfg.GOOGLE_LOGIN_CLIENT_ID!,this.cfg.GOOGLE_LOGIN_CLIENT_SECRET!,this.redirect,code,flow.verifier,flow.nonce);
      const session=await this.auth.acceptGoogle(identity,flow.mode,flow.inviteHash,flow.userId,flow.sessionHash,req.headers['user-agent']);
      if(flow.mode==='link'){destination='/settings/account?google=linked';}
      else if(session){ this.sessions.setCookie(res,session); destination='/'; }
    } catch { /* No identity, token, state or invite is logged or included in redirects. */ }
    res.redirect(302,destination);
  }
  @PasskeyLimit() @Delete('link') @HttpCode(204)
  async unlink(@Req() req:AuthedRequest,@CurrentUser() u:SessionUser,@Body(new ZodPipe(Proof)) body:z.infer<typeof Proof>) {
    await this.proof(u,req,body);
    await this.db.transaction(async tx=>{
      await tx.execute(sql`select pg_advisory_xact_lock(1790605279, 1)`);
      if (!(await tx.$count(schema.passkeys,eq(schema.passkeys.userId,u.id))) && !(await tx.$count(schema.passwordCredentials,eq(schema.passwordCredentials.userId,u.id)))) throw denied();
      await tx.delete(schema.googleIdentities).where(eq(schema.googleIdentities.userId,u.id));
    });
    await this.sessions.endOthers(u.id,req.cookies[SESSION_COOKIE]);
  }
}
